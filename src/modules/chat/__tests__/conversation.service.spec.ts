import { ConversationStatus } from '@prisma/client';
import { ConversationService } from '../application/services/conversation.service';
import { IConversationRepository } from '../domain/repositories/conversation.repository.interface';
import { ICourseLookupRepository } from '../domain/repositories/course-lookup.repository.interface';
import { IEnrollmentLookupRepository } from '../domain/repositories/enrollment-lookup.repository.interface';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { NotEnrolledException } from '../domain/exceptions/not-enrolled.exception';

describe('ConversationService', () => {
  let service: ConversationService;
  let conversationRepository: jest.Mocked<IConversationRepository>;
  let courseLookupRepository: jest.Mocked<ICourseLookupRepository>;
  let enrollmentLookupRepository: jest.Mocked<IEnrollmentLookupRepository>;

  const course = {
    id: 'course-1',
    title: 'TypeScript 101',
    instructorId: 'instructor-1',
  };
  const conversation = {
    id: 'conversation-1',
    studentId: 'student-1',
    courseId: 'course-1',
    status: ConversationStatus.ACTIVE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    conversationRepository = {
      findById: jest.fn(),
      findByIdWithCourse: jest.fn(),
      getOrCreate: jest.fn(),
      markEscalated: jest.fn(),
      reactivateIfResolved: jest.fn(),
    };
    courseLookupRepository = {
      findPublishedById: jest.fn().mockResolvedValue(course),
    };
    enrollmentLookupRepository = {
      hasActiveEnrollment: jest.fn().mockResolvedValue(true),
    };

    service = new ConversationService(
      conversationRepository,
      courseLookupRepository,
      enrollmentLookupRepository,
    );
  });

  it('throws CourseNotFoundException when the course is not published', async () => {
    courseLookupRepository.findPublishedById.mockResolvedValue(null);

    await expect(service.getOrCreate('student-1', 'course-1')).rejects.toThrow(
      CourseNotFoundException,
    );
    expect(conversationRepository.getOrCreate).not.toHaveBeenCalled();
  });

  it('throws NotEnrolledException when the student has no active enrollment', async () => {
    enrollmentLookupRepository.hasActiveEnrollment.mockResolvedValue(false);

    await expect(service.getOrCreate('student-1', 'course-1')).rejects.toThrow(
      NotEnrolledException,
    );
    expect(conversationRepository.getOrCreate).not.toHaveBeenCalled();
  });

  it('gets-or-creates the conversation for an enrolled student', async () => {
    conversationRepository.getOrCreate.mockResolvedValue(conversation);

    const result = await service.getOrCreate('student-1', 'course-1');

    expect(conversationRepository.getOrCreate).toHaveBeenCalledWith(
      'student-1',
      'course-1',
    );
    expect(result.id).toBe('conversation-1');
  });
});
