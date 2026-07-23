import { ConversationStatus, MessageRole, Role } from '@prisma/client';
import { GetConversationHistoryHandler } from '../application/queries/get-conversation-history/get-conversation-history.handler';
import { GetConversationHistoryQuery } from '../application/queries/get-conversation-history/get-conversation-history.query';
import { IConversationRepository } from '../domain/repositories/conversation.repository.interface';
import { IMessageRepository } from '../domain/repositories/message.repository.interface';
import { ConversationNotFoundException } from '../domain/exceptions/conversation-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('GetConversationHistoryHandler', () => {
  let handler: GetConversationHistoryHandler;
  let conversationRepository: jest.Mocked<IConversationRepository>;
  let messageRepository: jest.Mocked<IMessageRepository>;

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
      findByConversation: jest.fn().mockResolvedValue({
        data: [
          {
            id: 'message-1',
            conversationId: 'conversation-1',
            role: MessageRole.USER,
            content: 'hi',
            lessonId: null,
            confidenceScore: null,
            retrievedChunkIds: [],
            createdAt: new Date(),
          },
        ],
        nextCursor: null,
      }),
    };

    handler = new GetConversationHistoryHandler(
      conversationRepository,
      messageRepository,
    );
  });

  it('throws ConversationNotFoundException when the conversation does not exist', async () => {
    conversationRepository.findByIdWithCourse.mockResolvedValue(null);

    await expect(
      handler.execute(
        new GetConversationHistoryQuery(
          'conversation-1',
          'student-1',
          Role.STUDENT,
          undefined,
          20,
        ),
      ),
    ).rejects.toThrow(ConversationNotFoundException);
  });

  it('throws OwnershipViolationException for an unrelated student', async () => {
    await expect(
      handler.execute(
        new GetConversationHistoryQuery(
          'conversation-1',
          'someone-else',
          Role.STUDENT,
          undefined,
          20,
        ),
      ),
    ).rejects.toThrow(OwnershipViolationException);
  });

  it('throws OwnershipViolationException for an instructor who does not own the course', async () => {
    await expect(
      handler.execute(
        new GetConversationHistoryQuery(
          'conversation-1',
          'other-instructor',
          Role.INSTRUCTOR,
          undefined,
          20,
        ),
      ),
    ).rejects.toThrow(OwnershipViolationException);
  });

  it('allows the owning student', async () => {
    const result = await handler.execute(
      new GetConversationHistoryQuery(
        'conversation-1',
        'student-1',
        Role.STUDENT,
        undefined,
        20,
      ),
    );
    expect(result.data).toHaveLength(1);
  });

  it("allows the course's owning instructor", async () => {
    const result = await handler.execute(
      new GetConversationHistoryQuery(
        'conversation-1',
        'instructor-1',
        Role.INSTRUCTOR,
        undefined,
        20,
      ),
    );
    expect(result.data).toHaveLength(1);
  });

  it('allows an admin regardless of ownership', async () => {
    const result = await handler.execute(
      new GetConversationHistoryQuery(
        'conversation-1',
        'admin-1',
        Role.ADMIN,
        undefined,
        20,
      ),
    );
    expect(result.data).toHaveLength(1);
  });
});
