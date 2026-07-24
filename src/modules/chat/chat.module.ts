import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { QueuesModule } from '../../queues/queues.module';
import { AiModule } from '../ai/ai.module';
import { ConversationsController } from './presentation/controllers/conversations.controller';
import { EscalationsController } from './presentation/controllers/escalations.controller';
import { ChatGateway } from './presentation/gateways/chat.gateway';
import { ConversationService } from './application/services/conversation.service';
import { EscalationQueryService } from './application/services/escalation-query.service';
import { EscalationExpirySweepService } from './application/services/escalation-expiry-sweep.service';
import { SendMessageHandler } from './application/commands/send-message/send-message.handler';
import { AnswerEscalationHandler } from './application/commands/answer-escalation/answer-escalation.handler';
import { GetConversationHistoryHandler } from './application/queries/get-conversation-history/get-conversation-history.handler';
import { CONVERSATION_REPOSITORY } from './domain/repositories/conversation.repository.interface';
import { ConversationRepository } from './infrastructure/persistence/conversation.repository';
import { MESSAGE_REPOSITORY } from './domain/repositories/message.repository.interface';
import { MessageRepository } from './infrastructure/persistence/message.repository';
import { ESCALATION_REPOSITORY } from './domain/repositories/escalation.repository.interface';
import { EscalationRepository } from './infrastructure/persistence/escalation.repository';
import { ENROLLMENT_LOOKUP_REPOSITORY } from './domain/repositories/enrollment-lookup.repository.interface';
import { EnrollmentLookupRepository } from './infrastructure/persistence/enrollment-lookup.repository';
import { COURSE_LOOKUP_REPOSITORY } from './domain/repositories/course-lookup.repository.interface';
import { CourseLookupRepository } from './infrastructure/persistence/course-lookup.repository';
import { CHAT_REALTIME_GATEWAY } from './domain/gateways/chat-realtime.gateway.interface';
import { MESSAGE_SEND_RATE_LIMITER } from './infrastructure/rate-limit/message-send-rate-limiter.interface';
import { MessageSendRateLimiter } from './infrastructure/rate-limit/message-send-rate-limiter.service';

const COMMAND_AND_QUERY_HANDLERS = [
  SendMessageHandler,
  AnswerEscalationHandler,
  GetConversationHistoryHandler,
];

/**
 * `EscalationExpirySweepService` is exported for `jobs/escalation-sweep`
 * (folder-structure.md) to reuse, the same pattern as `students`' export of
 * `CertificateIssuanceService` for its own safety-net sweep (Phase 7).
 */
@Module({
  imports: [CqrsModule, QueuesModule, AiModule],
  controllers: [ConversationsController, EscalationsController],
  providers: [
    ChatGateway,
    ConversationService,
    EscalationQueryService,
    EscalationExpirySweepService,
    ...COMMAND_AND_QUERY_HANDLERS,
    { provide: CONVERSATION_REPOSITORY, useClass: ConversationRepository },
    { provide: MESSAGE_REPOSITORY, useClass: MessageRepository },
    { provide: ESCALATION_REPOSITORY, useClass: EscalationRepository },
    {
      provide: ENROLLMENT_LOOKUP_REPOSITORY,
      useClass: EnrollmentLookupRepository,
    },
    { provide: COURSE_LOOKUP_REPOSITORY, useClass: CourseLookupRepository },
    // `useExisting`, not `useClass` — the gateway instance itself implements
    // `IChatRealtimeGateway`; this must resolve to the *same* instance Nest
    // wires up as a WebSocket gateway, not a second one.
    { provide: CHAT_REALTIME_GATEWAY, useExisting: ChatGateway },
    {
      provide: MESSAGE_SEND_RATE_LIMITER,
      useClass: MessageSendRateLimiter,
    },
  ],
  exports: [EscalationExpirySweepService],
})
export class ChatModule {}
