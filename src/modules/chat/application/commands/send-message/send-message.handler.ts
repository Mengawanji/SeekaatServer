import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { MessageRole } from '@prisma/client';
import {
  type IConversationRepository,
  CONVERSATION_REPOSITORY,
} from '../../../domain/repositories/conversation.repository.interface';
import {
  type IMessageRepository,
  MESSAGE_REPOSITORY,
} from '../../../domain/repositories/message.repository.interface';
import {
  type IEscalationRepository,
  ESCALATION_REPOSITORY,
} from '../../../domain/repositories/escalation.repository.interface';
import { ConversationNotFoundException } from '../../../domain/exceptions/conversation-not-found.exception';
import { EscalationCreatedEvent } from '../../../domain/events/escalation-created.event';
import { EventPublisherService } from '../../../../../queues/producers/event-publisher.service';
import { OwnershipViolationException } from '../../../../../common/exceptions/ownership-violation.exception';
import { ESCALATION_EXPIRY_MS } from '../../constants/escalation.constants';
import { SendMessageCommand, SendMessageResult } from './send-message.command';

/**
 * Handles `message:send` (api-spec.md's WebSocket table): persists the
 * student's message, then — since `ai` (Phase 10) doesn't exist yet — always
 * escalates to the course's instructor. This is architecturally correct for
 * Phase 9, not a placeholder shortcut: architecture.md §6.4's confidence
 * gate already escalates whenever no good answer is available, and "no `ai`
 * module at all" is exactly that case for every question today. See
 * dependency-graph.md's `chat -> ai` note for how a real generated answer
 * (via `ai`'s command-bus handler) supersedes this once Phase 10 lands.
 */
@CommandHandler(SendMessageCommand)
export class SendMessageHandler implements ICommandHandler<SendMessageCommand> {
  constructor(
    @Inject(CONVERSATION_REPOSITORY)
    private readonly conversationRepository: IConversationRepository,
    @Inject(MESSAGE_REPOSITORY)
    private readonly messageRepository: IMessageRepository,
    @Inject(ESCALATION_REPOSITORY)
    private readonly escalationRepository: IEscalationRepository,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async execute(command: SendMessageCommand): Promise<SendMessageResult> {
    const { conversationId, studentId, content, lessonId } = command;

    const conversation =
      await this.conversationRepository.findByIdWithCourse(conversationId);
    if (!conversation) {
      throw new ConversationNotFoundException();
    }
    if (conversation.studentId !== studentId) {
      throw new OwnershipViolationException();
    }

    const userMessage = await this.messageRepository.create({
      conversationId,
      role: MessageRole.USER,
      content,
      lessonId,
    });

    const escalation = await this.escalationRepository.create({
      messageId: userMessage.id,
      courseId: conversation.courseId,
      instructorId: conversation.course.instructorId,
      expiresAt: new Date(Date.now() + ESCALATION_EXPIRY_MS),
    });
    await this.conversationRepository.markEscalated(conversationId);

    await this.eventPublisher.publish(
      new EscalationCreatedEvent(
        escalation.id,
        userMessage.id,
        conversation.courseId,
        conversation.course.instructorId,
      ),
    );

    return { userMessage, escalation };
  }
}
