import {
  ConversationStatus,
  EscalationStatus,
  MessageRole,
} from '@prisma/client';
import { SendMessageHandler } from '../application/commands/send-message/send-message.handler';
import { SendMessageCommand } from '../application/commands/send-message/send-message.command';
import { IConversationRepository } from '../domain/repositories/conversation.repository.interface';
import { IMessageRepository } from '../domain/repositories/message.repository.interface';
import { IEscalationRepository } from '../domain/repositories/escalation.repository.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { ConversationNotFoundException } from '../domain/exceptions/conversation-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';
import { EscalationCreatedEvent } from '../domain/events/escalation-created.event';

describe('SendMessageHandler (exit-adjacent: every message escalates in Phase 9, no ai yet)', () => {
  let handler: SendMessageHandler;
  let conversationRepository: jest.Mocked<IConversationRepository>;
  let messageRepository: jest.Mocked<IMessageRepository>;
  let escalationRepository: jest.Mocked<IEscalationRepository>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const conversationWithCourse = {
    id: 'conversation-1',
    studentId: 'student-1',
    courseId: 'course-1',
    status: ConversationStatus.ACTIVE,
    createdAt: new Date(),
    updatedAt: new Date(),
    course: {
      id: 'course-1',
      title: 'TypeScript 101',
      instructorId: 'instructor-1',
    },
  };

  beforeEach(() => {
    conversationRepository = {
      findById: jest.fn(),
      findByIdWithCourse: jest.fn().mockResolvedValue(conversationWithCourse),
      getOrCreate: jest.fn(),
      markEscalated: jest.fn(),
      reactivateIfResolved: jest.fn(),
    };
    messageRepository = {
      create: jest.fn(),
      findByConversation: jest.fn(),
    };
    escalationRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByInstructor: jest.fn(),
      countOpenForConversation: jest.fn(),
      answer: jest.fn(),
      findExpiredOpen: jest.fn(),
      markExpired: jest.fn(),
    };
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;

    handler = new SendMessageHandler(
      conversationRepository,
      messageRepository,
      escalationRepository,
      eventPublisher,
    );
  });

  it('throws ConversationNotFoundException when the conversation does not exist', async () => {
    conversationRepository.findByIdWithCourse.mockResolvedValue(null);

    await expect(
      handler.execute(
        new SendMessageCommand('conversation-1', 'student-1', 'hi'),
      ),
    ).rejects.toThrow(ConversationNotFoundException);
    expect(messageRepository.create).not.toHaveBeenCalled();
  });

  it('throws OwnershipViolationException for a non-owning caller', async () => {
    await expect(
      handler.execute(
        new SendMessageCommand('conversation-1', 'someone-else', 'hi'),
      ),
    ).rejects.toThrow(OwnershipViolationException);
    expect(messageRepository.create).not.toHaveBeenCalled();
  });

  it('persists the USER message, creates exactly one Escalation, marks the conversation ESCALATED, and publishes EscalationCreatedEvent', async () => {
    messageRepository.create.mockResolvedValue({
      id: 'message-1',
      conversationId: 'conversation-1',
      role: MessageRole.USER,
      content: 'How does this work?',
      lessonId: null,
      confidenceScore: null,
      retrievedChunkIds: [],
      createdAt: new Date(),
    });
    escalationRepository.create.mockResolvedValue({
      id: 'escalation-1',
      messageId: 'message-1',
      courseId: 'course-1',
      instructorId: 'instructor-1',
      status: EscalationStatus.OPEN,
      instructorAnswer: null,
      answeredAt: null,
      expiresAt: new Date(),
      createdAt: new Date(),
    });

    const result = await handler.execute(
      new SendMessageCommand(
        'conversation-1',
        'student-1',
        'How does this work?',
        'lesson-1',
      ),
    );

    expect(messageRepository.create).toHaveBeenCalledWith({
      conversationId: 'conversation-1',
      role: MessageRole.USER,
      content: 'How does this work?',
      lessonId: 'lesson-1',
    });
    expect(escalationRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: 'message-1',
        courseId: 'course-1',
        instructorId: 'instructor-1',
      }),
    );
    expect(conversationRepository.markEscalated).toHaveBeenCalledWith(
      'conversation-1',
    );
    expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(eventPublisher.publish).toHaveBeenCalledWith(
      new EscalationCreatedEvent(
        'escalation-1',
        'message-1',
        'course-1',
        'instructor-1',
      ),
    );
    expect(result.userMessage.id).toBe('message-1');
    expect(result.escalation.id).toBe('escalation-1');
  });
});
