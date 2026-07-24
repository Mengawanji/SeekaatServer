import { Inject } from '@nestjs/common';
import { CommandBus, CommandHandler, ICommandHandler } from '@nestjs/cqrs';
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
import { GenerateAnswerCommand } from '../../../../ai/application/commands/generate-answer/generate-answer.command';
import { SendMessageCommand, SendMessageResult } from './send-message.command';

/**
 * Handles `message:send` (api-spec.md's WebSocket table): persists the
 * student's message, dispatches `GenerateAnswerCommand` (dependency-graph.md:
 * `chat -> ai`, "command bus call only") to generate + stream an answer,
 * persists it as an `ASSISTANT` message, and — per the confidence gate
 * (architecture.md §6.4) — escalates to the course's instructor when the
 * generated answer's `needsEscalation` comes back `true`. The escalation, if
 * any, is linked to the `ASSISTANT` message (the answer that needs review),
 * not the student's question — the question remains reachable via the
 * conversation's message history immediately preceding it.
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
    private readonly commandBus: CommandBus,
  ) {}

  async execute(command: SendMessageCommand): Promise<SendMessageResult> {
    const {
      conversationId,
      studentId,
      content,
      assistantMessageId,
      onToken,
      lessonId,
    } = command;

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

    const generated = await this.commandBus.execute(
      new GenerateAnswerCommand(
        conversation.courseId,
        content,
        lessonId,
        onToken,
      ),
    );

    const assistantMessage = await this.messageRepository.create({
      id: assistantMessageId,
      conversationId,
      role: MessageRole.ASSISTANT,
      content: generated.answer,
      lessonId,
      confidenceScore: generated.confidence,
      retrievedChunkIds: generated.retrievedChunkIds,
    });

    if (!generated.needsEscalation) {
      return { userMessage, assistantMessage, escalation: null };
    }

    const escalation = await this.escalationRepository.create({
      messageId: assistantMessage.id,
      courseId: conversation.courseId,
      instructorId: conversation.course.instructorId,
      expiresAt: new Date(Date.now() + ESCALATION_EXPIRY_MS),
    });
    await this.conversationRepository.markEscalated(conversationId);

    await this.eventPublisher.publish(
      new EscalationCreatedEvent(
        escalation.id,
        assistantMessage.id,
        conversation.courseId,
        conversation.course.instructorId,
      ),
    );

    return { userMessage, assistantMessage, escalation };
  }
}
