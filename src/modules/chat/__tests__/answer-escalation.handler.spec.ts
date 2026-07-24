import { EscalationStatus, MessageRole } from '@prisma/client';
import { AnswerEscalationHandler } from '../application/commands/answer-escalation/answer-escalation.handler';
import { AnswerEscalationCommand } from '../application/commands/answer-escalation/answer-escalation.command';
import { IEscalationRepository } from '../domain/repositories/escalation.repository.interface';
import { IConversationRepository } from '../domain/repositories/conversation.repository.interface';
import { IMessageRepository } from '../domain/repositories/message.repository.interface';
import { IChatRealtimeGateway } from '../domain/gateways/chat-realtime.gateway.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { EscalationNotFoundException } from '../domain/exceptions/escalation-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';
import { EscalationAnsweredEvent } from '../domain/events/escalation-answered.event';

describe('AnswerEscalationHandler (exit criterion path: pushes escalation:answered via IChatRealtimeGateway)', () => {
  let handler: AnswerEscalationHandler;
  let escalationRepository: jest.Mocked<IEscalationRepository>;
  let conversationRepository: jest.Mocked<IConversationRepository>;
  let messageRepository: jest.Mocked<IMessageRepository>;
  let chatRealtimeGateway: jest.Mocked<IChatRealtimeGateway>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const escalationWithContext = {
    id: 'escalation-1',
    messageId: 'message-1',
    courseId: 'course-1',
    instructorId: 'instructor-1',
    status: EscalationStatus.OPEN,
    instructorAnswer: null,
    answeredAt: null,
    expiresAt: new Date(),
    createdAt: new Date(),
    conversation: {
      id: 'conversation-1',
      studentId: 'student-1',
      courseId: 'course-1',
    },
    messageLessonId: 'lesson-1',
  };

  beforeEach(() => {
    escalationRepository = {
      create: jest.fn(),
      findById: jest.fn().mockResolvedValue(escalationWithContext),
      findByInstructor: jest.fn(),
      countOpenForConversation: jest.fn(),
      answer: jest.fn(),
      findExpiredOpen: jest.fn(),
      markExpired: jest.fn(),
    };
    conversationRepository = {
      findById: jest.fn(),
      findByIdWithCourse: jest.fn(),
      getOrCreate: jest.fn(),
      markEscalated: jest.fn(),
      reactivateIfResolved: jest.fn(),
    };
    messageRepository = {
      create: jest.fn(),
      findByConversation: jest.fn(),
    };
    chatRealtimeGateway = {
      emitEscalationAnswered: jest.fn(),
    };
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;

    handler = new AnswerEscalationHandler(
      escalationRepository,
      conversationRepository,
      messageRepository,
      chatRealtimeGateway,
      eventPublisher,
    );
  });

  it('throws EscalationNotFoundException when the escalation does not exist', async () => {
    escalationRepository.findById.mockResolvedValue(null);

    await expect(
      handler.execute(
        new AnswerEscalationCommand(
          'escalation-1',
          'instructor-1',
          'Here is why',
        ),
      ),
    ).rejects.toThrow(EscalationNotFoundException);
    expect(escalationRepository.answer).not.toHaveBeenCalled();
  });

  it('throws OwnershipViolationException for a non-owning instructor', async () => {
    await expect(
      handler.execute(
        new AnswerEscalationCommand(
          'escalation-1',
          'someone-else',
          'Here is why',
        ),
      ),
    ).rejects.toThrow(OwnershipViolationException);
    expect(escalationRepository.answer).not.toHaveBeenCalled();
  });

  it('answers, records an INSTRUCTOR message, reactivates the conversation, publishes the event, and pushes escalation:answered exactly once', async () => {
    escalationRepository.answer.mockResolvedValue({
      ...escalationWithContext,
      status: EscalationStatus.ANSWERED,
      instructorAnswer: 'Here is why',
      answeredAt: new Date(),
    });

    const result = await handler.execute(
      new AnswerEscalationCommand(
        'escalation-1',
        'instructor-1',
        'Here is why',
      ),
    );

    expect(escalationRepository.answer).toHaveBeenCalledWith(
      'escalation-1',
      'Here is why',
    );
    expect(messageRepository.create).toHaveBeenCalledWith({
      conversationId: 'conversation-1',
      role: MessageRole.INSTRUCTOR,
      content: 'Here is why',
    });
    expect(conversationRepository.reactivateIfResolved).toHaveBeenCalledWith(
      'conversation-1',
    );
    expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(eventPublisher.publish).toHaveBeenCalledWith(
      new EscalationAnsweredEvent(
        'escalation-1',
        'message-1',
        'course-1',
        'student-1',
        'Here is why',
        'lesson-1',
      ),
    );
    expect(chatRealtimeGateway.emitEscalationAnswered).toHaveBeenCalledTimes(1);
    expect(chatRealtimeGateway.emitEscalationAnswered).toHaveBeenCalledWith(
      'conversation-1',
      'escalation-1',
      'Here is why',
    );
    expect(result.status).toBe(EscalationStatus.ANSWERED);
  });
});
