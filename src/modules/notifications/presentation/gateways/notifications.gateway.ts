import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { DefaultEventsMap, Server, Socket } from 'socket.io';
import { AppConfigService } from '../../../../config/app-config.service';
import { JwtPayload } from '../../../../common/types/jwt-payload.type';
import {
  INotificationsRealtimeGateway,
  NotificationPushPayload,
} from '../../domain/gateways/notifications-realtime.gateway.interface';
import {
  NOTIFICATIONS_NAMESPACE,
  getNotificationsCorsOrigins,
  notificationsRoomName,
} from '../../notifications.constants';

// See `chat`'s `ChatGateway` for why `data` is typed via the 4th generic
// parameter rather than an `&` intersection (collapses back to `any`).
type AuthenticatedSocket = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  { user?: JwtPayload }
>;

/**
 * Socket.IO `/notifications` namespace (api-spec.md: "server-push only,
 * event `notification:new`"). Requires the Redis adapter (already applied
 * app-wide in `main.ts`) for a push to reach a client connected to a
 * different API instance, same as `/chat` (architecture.md §7).
 *
 * Server-push only — unlike `ChatGateway`, there are no
 * `@SubscribeMessage` handlers: a connected client is authenticated once at
 * connect time and auto-joined to its own `user:${userId}` room, then only
 * ever receives `notification:new` pushes `NotificationService.dispatch`
 * triggers via `emitNotificationNew`.
 */
@WebSocketGateway({
  namespace: NOTIFICATIONS_NAMESPACE,
  cors: { origin: getNotificationsCorsOrigins(), credentials: true },
})
export class NotificationsGateway
  implements OnGatewayConnection, INotificationsRealtimeGateway
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationsGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly appConfig: AppConfigService,
  ) {}

  handleConnection(client: AuthenticatedSocket): void {
    const token = this.extractToken(client);
    if (!token) {
      this.logger.debug(`Rejected socket ${client.id}: no bearer token`);
      client.disconnect(true);
      return;
    }

    try {
      const user = this.jwtService.verify<JwtPayload>(token, {
        secret: this.appConfig.jwt.accessSecret,
      });
      client.data.user = user;
      void client.join(notificationsRoomName(user.sub));
      this.logger.debug(`Socket ${client.id} authenticated as ${user.sub}`);
    } catch {
      this.logger.debug(`Rejected socket ${client.id}: invalid/expired token`);
      client.disconnect(true);
    }
  }

  /** `INotificationsRealtimeGateway` — called from `NotificationService.dispatch`, a RabbitMQ-consumer-triggered flow with no socket connection of its own. */
  emitNotificationNew(
    userId: string,
    notification: NotificationPushPayload,
  ): void {
    this.server
      .to(notificationsRoomName(userId))
      .emit('notification:new', notification);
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
