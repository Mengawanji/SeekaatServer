import {
  ConversationStatus,
  EscalationStatus,
  MessageRole,
  Prisma,
} from '@prisma/client';
import { CommandBus } from '@nestjs/cqrs';
import { SendMessageHandler } from '../application/commands/send-message/send-message.handler';
import { SendMessageCommand } from '../application/commands/send-message/send-message.command';
import { IConversationRepository } from '../domain/repositories/conversation.repository.interface';
import { IMessageRepository } from '../domain/repositories/message.repository.interface';
import { IEscalationRepository } from '../domain/repositories/escalation.repository.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { ConversationNotFoundException } from '../domain/exceptions/conversation-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';
import { EscalationCreatedEvent } from '../domain/events/escalation-created.event';
import { GenerateAnswerCommand } from '../../ai/application/commands/generate-answer/generate-answer.command';

describe('SendMessageHandler (persists USER + ASSISTANT messages, escalates per the confidence gate)', () => {
  let handler: SendMessageHandler;
  let conversationRepository: jest.Mocked<IConversationRepository>;
  let messageRepository: jest.Mocked<IMessageRepository>;
  let escalationRepository: jest.Mocked<IEscalationRepository>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let commandBus: jest.Mocked<CommandBus>;
  const onToken = jest.fn();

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

  const userMessage = {
    id: 'message-1',
    conversationId: 'conversation-1',
    role: MessageRole.USER,
    content: 'How does this work?',
    lessonId: 'lesson-1',
    confidenceScore: null,
    retrievedChunkIds: [],
    createdAt: new Date(),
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
    commandBus = { execute: jest.fn() } as unknown as jest.Mocked<CommandBus>;

    handler = new SendMessageHandler(
      conversationRepository,
      messageRepository,
      escalationRepository,
      eventPublisher,
      commandBus,
    );
  });

  it('throws ConversationNotFoundException when the conversation does not exist', async () => {
    conversationRepository.findByIdWithCourse.mockResolvedValue(null);

    await expect(
      handler.execute(
        new SendMessageCommand(
          'conversation-1',
          'student-1',
          'hi',
          'assistant-1',
          onToken,
        ),
      ),
    ).rejects.toThrow(ConversationNotFoundException);
    expect(messageRepository.create).not.toHaveBeenCalled();
  });

  it('throws OwnershipViolationException for a non-owning caller', async () => {
    await expect(
      handler.execute(
        new SendMessageCommand(
          'conversation-1',
          'someone-else',
          'hi',
          'assistant-1',
          onToken,
        ),
      ),
    ).rejects.toThrow(OwnershipViolationException);
    expect(messageRepository.create).not.toHaveBeenCalled();
  });

  it('persists the USER message and dispatches GenerateAnswerCommand with the course id, question, lessonId, and onToken', async () => {
    messageRepository.create.mockResolvedValueOnce(userMessage);
    messageRepository.create.mockResolvedValueOnce({
      ...userMessage,
      id: 'assistant-1',
      role: MessageRole.ASSISTANT,
      content: 'Here is the answer',
      confidenceScore: new Prisma.Decimal(8),
    });
    commandBus.execute.mockResolvedValue({
      answer: 'Here is the answer',
      confidence: 8,
      needsEscalation: false,
      retrievedChunkIds: ['chunk-1'],
    });

    await handler.execute(
      new SendMessageCommand(
        'conversation-1',
        'student-1',
        'How does this work?',
        'assistant-1',
        onToken,
        'lesson-1',
      ),
    );

    expect(messageRepository.create).toHaveBeenNthCalledWith(1, {
      conversationId: 'conversation-1',
      role: MessageRole.USER,
      content: 'How does this work?',
      lessonId: 'lesson-1',
    });
    expect(commandBus.execute).toHaveBeenCalledWith(
      new GenerateAnswerCommand(
        'course-1',
        'How does this work?',
        'lesson-1',
        onToken,
      ),
    );
  });

  it('persists the ASSISTANT message with the generated confidence/retrievedChunkIds and does not escalate when the gate clears', async () => {
    messageRepository.create.mockResolvedValueOnce(userMessage);
    messageRepository.create.mockResolvedValueOnce({
      ...userMessage,
      id: 'assistant-1',
      role: MessageRole.ASSISTANT,
      content: 'Here is the answer',
      confidenceScore: new Prisma.Decimal(8),
      retrievedChunkIds: ['chunk-1'],
    });
    commandBus.execute.mockResolvedValue({
      answer: 'Here is the answer',
      confidence: 8,
      needsEscalation: false,
      retrievedChunkIds: ['chunk-1'],
    });

    const result = await handler.execute(
      new SendMessageCommand(
        'conversation-1',
        'student-1',
        'How does this work?',
        'assistant-1',
        onToken,
        'lesson-1',
      ),
    );

    expect(messageRepository.create).toHaveBeenNthCalledWith(2, {
      id: 'assistant-1',
      conversationId: 'conversation-1',
      role: MessageRole.ASSISTANT,
      content: 'Here is the answer',
      lessonId: 'lesson-1',
      confidenceScore: 8,
      retrievedChunkIds: ['chunk-1'],
    });
    expect(escalationRepository.create).not.toHaveBeenCalled();
    expect(conversationRepository.markEscalated).not.toHaveBeenCalled();
    expect(eventPublisher.publish).not.toHaveBeenCalled();
    expect(result.escalation).toBeNull();
    expect(result.assistantMessage.id).toBe('assistant-1');
  });

  it('creates an Escalation linked to the ASSISTANT message, marks the conversation ESCALATED, and publishes EscalationCreatedEvent when the gate trips', async () => {
    messageRepository.create.mockResolvedValueOnce(userMessage);
    messageRepository.create.mockResolvedValueOnce({
      ...userMessage,
      id: 'assistant-1',
      role: MessageRole.ASSISTANT,
      content: "I'm not sure",
      confidenceScore: new Prisma.Decimal(1),
      retrievedChunkIds: [],
    });
    commandBus.execute.mockResolvedValue({
      answer: "I'm not sure",
      confidence: 1,
      needsEscalation: true,
      retrievedChunkIds: [],
    });
    escalationRepository.create.mockResolvedValue({
      id: 'escalation-1',
      messageId: 'assistant-1',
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
        'assistant-1',
        onToken,
        'lesson-1',
      ),
    );

    expect(escalationRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: 'assistant-1',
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
        'assistant-1',
        'course-1',
        'instructor-1',
      ),
    );
    expect(result.userMessage.id).toBe('message-1');
    expect(result.escalation?.id).toBe('escalation-1');
  });
});
