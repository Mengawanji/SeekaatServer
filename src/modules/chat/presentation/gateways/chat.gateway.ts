import { randomUUID } from 'node:crypto';
import { Inject, Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { CommandBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { DefaultEventsMap, Server, Socket } from 'socket.io';
import { Role } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import { JwtPayload } from '../../../../common/types/jwt-payload.type';
import {
  type IConversationRepository,
  CONVERSATION_REPOSITORY,
} from '../../domain/repositories/conversation.repository.interface';
import { type IChatRealtimeGateway } from '../../domain/gateways/chat-realtime.gateway.interface';
import {
  type IMessageSendRateLimiter,
  MESSAGE_SEND_RATE_LIMITER,
} from '../../infrastructure/rate-limit/message-send-rate-limiter.interface';
import { ConversationJoinWsDto } from '../../application/dto/conversation-join-ws.dto';
import { SendMessageWsDto } from '../../application/dto/send-message-ws.dto';
import { SendMessageCommand } from '../../application/commands/send-message/send-message.command';
import { CHAT_NAMESPACE, getChatCorsOrigins } from '../../chat.constants';

// `Socket`'s 4th generic parameter types its `data` property (defaults to
// `any`, which would silently swallow this augmentation under a plain
// intersection — `any & X` collapses back to `any` — hence the generic
// instantiation here rather than `Socket & { data: {...} }`).
type AuthenticatedSocket = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  { user?: JwtPayload }
>;

/**
 * Socket.IO `/chat` namespace (api-spec.md's WebSocket table). Requires the
 * Redis adapter (`websocket/redis-io.adapter.ts`, wired in `main.ts`) for
 * room broadcasts to reach clients connected to a different API instance —
 * implementation-plan.md's Phase 9 exit criterion.
 *
 * Auth happens once, at connection time (`handleConnection`), reading the
 * JWT from the Socket.IO handshake — not through the global `JwtAuthGuard`,
 * which only ever applies to HTTP contexts (see that guard's own
 * `getType() !== 'http'` bypass clause). An unauthenticated or
 * invalid-token connection is disconnected immediately, before any
 * `@SubscribeMessage` handler can run.
 */
@WebSocketGateway({
  namespace: CHAT_NAMESPACE,
  cors: { origin: getChatCorsOrigins(), credentials: true },
})
export class ChatGateway implements OnGatewayConnection, IChatRealtimeGateway {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly appConfig: AppConfigService,
    private readonly commandBus: CommandBus,
    @Inject(CONVERSATION_REPOSITORY)
    private readonly conversationRepository: IConversationRepository,
    @Inject(MESSAGE_SEND_RATE_LIMITER)
    private readonly rateLimiter: IMessageSendRateLimiter,
  ) {}

  handleConnection(client: AuthenticatedSocket): void {
    const token = this.extractToken(client);
    if (!token) {
      this.logger.debug(`Rejected socket ${client.id}: no bearer token`);
      client.disconnect(true);
      return;
    }

    try {
      client.data.user = this.jwtService.verify<JwtPayload>(token, {
        secret: this.appConfig.jwt.accessSecret,
      });
      this.logger.debug(
        `Socket ${client.id} authenticated as ${client.data.user.sub}`,
      );
    } catch {
      this.logger.debug(`Rejected socket ${client.id}: invalid/expired token`);
      client.disconnect(true);
    }
  }

  @SubscribeMessage('conversation:join')
  async handleConversationJoin(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() dto: ConversationJoinWsDto,
  ): Promise<void> {
    const user = client.data.user;
    if (!user) {
      client.disconnect(true);
      return;
    }

    const conversation = await this.conversationRepository.findByIdWithCourse(
      dto.conversationId,
    );
    if (!conversation || !this.canAccessConversation(conversation, user)) {
      return;
    }

    await client.join(this.roomName(dto.conversationId));
    client.emit('conversation:joined', { conversationId: dto.conversationId });
  }

  @SubscribeMessage('message:send')
  async handleMessageSend(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() dto: SendMessageWsDto,
  ): Promise<void> {
    const user = client.data.user;
    if (!user) {
      client.disconnect(true);
      return;
    }

    const allowed = await this.rateLimiter.isAllowed(user.sub);
    if (!allowed) {
      client.emit('error', {
        message: 'Rate limit exceeded, try again shortly',
      });
      return;
    }

    const room = this.roomName(dto.conversationId);
    // Generated here, not by `SendMessageHandler`/`ai`, so `message:chunk`
    // events can carry the assistant message's real id from the very first
    // streamed token — well before the row exists (api-spec.md:
    // `message:chunk` -> `{ messageId, delta }`). The same id is threaded
    // through to `MessageRepository.create` as an explicit primary key.
    const assistantMessageId = randomUUID();
    const onToken = (delta: string): void => {
      this.server
        .to(room)
        .emit('message:chunk', { messageId: assistantMessageId, delta });
    };

    const { assistantMessage, escalation } = await this.commandBus.execute(
      new SendMessageCommand(
        dto.conversationId,
        user.sub,
        dto.content,
        assistantMessageId,
        onToken,
        dto.lessonId,
      ),
    );

    this.server.to(room).emit('message:complete', {
      messageId: assistantMessage.id,
      confidenceScore: assistantMessage.confidenceScore
        ? Number(assistantMessage.confidenceScore)
        : null,
    });

    if (escalation) {
      this.server
        .to(room)
        .emit('escalation:created', { escalationId: escalation.id });
    }
  }

  /** `IChatRealtimeGateway` — called from `AnswerEscalationHandler`, a REST-triggered flow with no socket connection of its own. */
  emitEscalationAnswered(
    conversationId: string,
    escalationId: string,
    instructorAnswer: string,
  ): void {
    this.server
      .to(this.roomName(conversationId))
      .emit('escalation:answered', { escalationId, instructorAnswer });
  }

  private canAccessConversation(
    conversation: { studentId: string; course: { instructorId: string } },
    user: JwtPayload,
  ): boolean {
    if (conversation.studentId === user.sub) {
      return true;
    }
    if (
      user.role === Role.INSTRUCTOR &&
      conversation.course.instructorId === user.sub
    ) {
      return true;
    }
    return user.role === Role.ADMIN;
  }

  private roomName(conversationId: string): string {
    return `conversation:${conversationId}`;
  }

  private extractToken(client: Socket): string | undefined {
    const authToken = client.handshake.auth?.token as string | undefined;
    if (authToken) {
      return authToken;
    }
    const header = client.handshake.headers.authorization;
    if (typeof header === 'string') {
      const [type, token] = header.split(' ');
      return type === 'Bearer' ? token : undefined;
    }
    return undefined;
  }
}
