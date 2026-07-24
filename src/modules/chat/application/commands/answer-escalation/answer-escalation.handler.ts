import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Escalation, MessageRole } from '@prisma/client';
import {
  type IEscalationRepository,
  ESCALATION_REPOSITORY,
} from '../../../domain/repositories/escalation.repository.interface';
import {
  type IConversationRepository,
  CONVERSATION_REPOSITORY,
} from '../../../domain/repositories/conversation.repository.interface';
import {
  type IMessageRepository,
  MESSAGE_REPOSITORY,
} from '../../../domain/repositories/message.repository.interface';
import {
  type IChatRealtimeGateway,
  CHAT_REALTIME_GATEWAY,
} from '../../../domain/gateways/chat-realtime.gateway.interface';
import { EscalationNotFoundException } from '../../../domain/exceptions/escalation-not-found.exception';
import { EscalationAnsweredEvent } from '../../../domain/events/escalation-answered.event';
import { EventPublisherService } from '../../../../../queues/producers/event-publisher.service';
import { OwnershipViolationException } from '../../../../../common/exceptions/ownership-violation.exception';
import { AnswerEscalationCommand } from './answer-escalation.command';

/**
 * Handles `POST /escalations/:id/answer` (api-spec.md): sets
 * `status=ANSWERED`, records the instructor's answer as a real `Message`
 * (`role=INSTRUCTOR`) in the conversation, reactivates the conversation if
 * this was its last open escalation, publishes `EscalationAnsweredEvent`,
 * and pushes `escalation:answered` to the student's socket via
 * `IChatRealtimeGateway` — the Redis-adapter-relayed cross-instance delivery
 * path implementation-plan.md's Phase 9 exit criterion validates.
 */
@CommandHandler(AnswerEscalationCommand)
export class AnswerEscalationHandler implements ICommandHandler<AnswerEscalationCommand> {
  constructor(
    @Inject(ESCALATION_REPOSITORY)
    private readonly escalationRepository: IEscalationRepository,
    @Inject(CONVERSATION_REPOSITORY)
    private readonly conversationRepository: IConversationRepository,
    @Inject(MESSAGE_REPOSITORY)
    private readonly messageRepository: IMessageRepository,
    @Inject(CHAT_REALTIME_GATEWAY)
    private readonly chatRealtimeGateway: IChatRealtimeGateway,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async execute(command: AnswerEscalationCommand): Promise<Escalation> {
    const { escalationId, instructorId, answer } = command;

    const escalation = await this.escalationRepository.findById(escalationId);
    if (!escalation) {
      throw new EscalationNotFoundException();
    }
    if (escalation.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }

    // `escalationRepository.answer` re-checks `status === OPEN` atomically
    // at write time (throws `EscalationNotOpenException` otherwise) —
    // defense-in-depth against a race, matching `RefundModerationService`'s
    // identical double-check shape.
    const updated = await this.escalationRepository.answer(
      escalationId,
      answer,
    );

    await this.messageRepository.create({
      conversationId: escalation.conversation.id,
      role: MessageRole.INSTRUCTOR,
      content: answer,
    });
    await this.conversationRepository.reactivateIfResolved(
      escalation.conversation.id,
    );

    await this.eventPublisher.publish(
      new EscalationAnsweredEvent(
        updated.id,
        updated.messageId,
        escalation.courseId,
        escalation.conversation.studentId,
        answer,
        escalation.messageLessonId,
      ),
    );

    this.chatRealtimeGateway.emitEscalationAnswered(
      escalation.conversation.id,
      updated.id,
      answer,
    );

    return updated;
  }
}
