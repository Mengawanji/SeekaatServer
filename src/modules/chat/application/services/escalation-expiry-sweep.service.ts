import { Inject, Injectable } from '@nestjs/common';
import {
  type IEscalationRepository,
  ESCALATION_REPOSITORY,
} from '../../domain/repositories/escalation.repository.interface';
import {
  type IConversationRepository,
  CONVERSATION_REPOSITORY,
} from '../../domain/repositories/conversation.repository.interface';
import { EscalationExpiredEvent } from '../../domain/events/escalation-expired.event';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';

const SWEEP_BATCH_SIZE = 100;

/**
 * `jobs/escalation-sweep` (folder-structure.md: "marks OPEN escalations past
 * expiresAt as EXPIRED"). Exported from `ChatModule` for the sweep job
 * module to reuse — same shape as `students`' `CertificateIssuanceService`
 * export for its own safety-net sweep (Phase 7).
 */
@Injectable()
export class EscalationExpirySweepService {
  constructor(
    @Inject(ESCALATION_REPOSITORY)
    private readonly escalationRepository: IEscalationRepository,
    @Inject(CONVERSATION_REPOSITORY)
    private readonly conversationRepository: IConversationRepository,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async sweepExpired(limit: number = SWEEP_BATCH_SIZE): Promise<number> {
    const expired = await this.escalationRepository.findExpiredOpen(limit);

    for (const escalation of expired) {
      await this.escalationRepository.markExpired(escalation.id);
      await this.conversationRepository.reactivateIfResolved(
        escalation.conversation.id,
      );
      await this.eventPublisher.publish(
        new EscalationExpiredEvent(
          escalation.id,
          escalation.conversation.studentId,
          escalation.courseId,
        ),
      );
    }

    return expired.length;
  }
}
