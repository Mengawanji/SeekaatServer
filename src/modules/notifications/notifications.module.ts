import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { NotificationsController } from './presentation/controllers/notifications.controller';
import { NotificationsGateway } from './presentation/gateways/notifications.gateway';
import { NotificationService } from './application/services/notification.service';
import { InstructorApprovalDecidedConsumer } from './application/events/instructor-approval-decided.consumer';
import { CoursePublishDecidedConsumer } from './application/events/course-publish-decided.consumer';
import { RefundDecidedConsumer } from './application/events/refund-decided.consumer';
import { EscalationCreatedConsumer } from './application/events/escalation-created.consumer';
import { EscalationAnsweredConsumer } from './application/events/escalation-answered.consumer';
import { EscalationExpiredConsumer } from './application/events/escalation-expired.consumer';
import { EnrollmentCompletedConsumer } from './application/events/enrollment-completed.consumer';
import { NOTIFICATION_REPOSITORY } from './domain/repositories/notification.repository.interface';
import { NotificationRepository } from './infrastructure/persistence/notification.repository';
import { USER_LOOKUP_REPOSITORY } from './domain/repositories/user-lookup.repository.interface';
import { UserLookupRepository } from './infrastructure/persistence/user-lookup.repository';
import { NOTIFICATIONS_REALTIME_GATEWAY } from './domain/gateways/notifications-realtime.gateway.interface';
import { MAILER_SERVICE } from './infrastructure/external/mailer/mailer.interface';
import { NodemailerMailerService } from './infrastructure/external/mailer/nodemailer-mailer.service';

const EVENT_CONSUMERS = [
  InstructorApprovalDecidedConsumer,
  CoursePublishDecidedConsumer,
  RefundDecidedConsumer,
  EscalationCreatedConsumer,
  EscalationAnsweredConsumer,
  EscalationExpiredConsumer,
  EnrollmentCompletedConsumer,
];

/**
 * Registered in `AppModule` (API process), not `WorkerModule` — like
 * `students`' `PurchaseCompletedConsumer`, every consumer here is a fast DB
 * write + best-effort email + WebSocket push, not CPU-heavy/long-running
 * work, and it needs the API process's live `NotificationsGateway`/Socket.IO
 * server to push over (`jobs/*` consumers never run alongside a WS
 * gateway). Per dependency-graph.md, `notifications` has zero module
 * dependencies beyond `QueuesModule` (for `@RabbitSubscribe` +
 * `EventPublisherService`) — every payload it needs arrives on the event
 * itself, and its own `infrastructure/persistence/user-lookup.repository.ts`
 * queries Prisma directly for a recipient's email rather than importing
 * `users`.
 */
@Module({
  imports: [QueuesModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsGateway,
    NotificationService,
    ...EVENT_CONSUMERS,
    { provide: NOTIFICATION_REPOSITORY, useClass: NotificationRepository },
    { provide: USER_LOOKUP_REPOSITORY, useClass: UserLookupRepository },
    // `useExisting`, not `useClass` — must resolve to the same instance Nest
    // wires up as a WebSocket gateway, matching `chat`'s
    // `CHAT_REALTIME_GATEWAY` binding.
    {
      provide: NOTIFICATIONS_REALTIME_GATEWAY,
      useExisting: NotificationsGateway,
    },
    { provide: MAILER_SERVICE, useClass: NodemailerMailerService },
  ],
})
export class NotificationsModule {}
