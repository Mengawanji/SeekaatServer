import { BookmarkService } from '../application/services/bookmark.service';
import { IBookmarkRepository } from '../domain/repositories/bookmark.repository.interface';
import { EnrollmentAccessService } from '../application/services/enrollment-access.service';
import { LessonNotFoundException } from '../domain/exceptions/lesson-not-found.exception';

describe('BookmarkService', () => {
  let service: BookmarkService;
  let bookmarkRepository: jest.Mocked<IBookmarkRepository>;
  let enrollmentAccessService: jest.Mocked<EnrollmentAccessService>;

  const baseEnrollment = {
    id: 'enrollment-1',
    studentId: 'student-1',
    courseId: 'course-1',
    purchaseId: 'purchase-1',
    enrolledAt: new Date(),
    completedAt: null,
  };

  beforeEach(() => {
    bookmarkRepository = {
      create: jest.fn(),
      findByEnrollment: jest.fn(),
    };
    enrollmentAccessService = {
      requireOwnedEnrollment: jest.fn().mockResolvedValue(baseEnrollment),
      requireLessonInCourse: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<EnrollmentAccessService>;

    service = new BookmarkService(bookmarkRepository, enrollmentAccessService);
  });

  describe('create', () => {
    it('propagates LessonNotFoundException when the lesson is not part of the course', async () => {
      enrollmentAccessService.requireLessonInCourse.mockRejectedValue(
        new LessonNotFoundException(),
      );

      await expect(
        service.create('enrollment-1', 'student-1', { lessonId: 'lesson-x' }),
      ).rejects.toThrow(LessonNotFoundException);
      expect(bookmarkRepository.create).not.toHaveBeenCalled();
    });

    it('creates the bookmark once ownership and lesson-in-course are validated', async () => {
      bookmarkRepository.create.mockResolvedValue({
        id: 'bookmark-1',
        enrollmentId: 'enrollment-1',
        lessonId: 'lesson-1',
        timestampSec: 30,
        note: 'Good part',
        createdAt: new Date(),
      });

      const result = await service.create('enrollment-1', 'student-1', {
        lessonId: 'lesson-1',
        timestampSec: 30,
        note: 'Good part',
      });

      expect(bookmarkRepository.create).toHaveBeenCalledWith({
        enrollmentId: 'enrollment-1',
        lessonId: 'lesson-1',
        timestampSec: 30,
        note: 'Good part',
      });
      expect(result.id).toBe('bookmark-1');
    });
  });

  describe('listByEnrollment', () => {
    it('returns a cursor-paginated response', async () => {
      bookmarkRepository.findByEnrollment.mockResolvedValue({
        data: [
          {
            id: 'bookmark-1',
            enrollmentId: 'enrollment-1',
            lessonId: 'lesson-1',
            timestampSec: null,
            note: null,
            createdAt: new Date(),
          },
        ],
        nextCursor: null,
      });

      const result = await service.listByEnrollment(
        'enrollment-1',
        'student-1',
        {
          limit: 20,
        },
      );

      expect(result.data).toHaveLength(1);
      expect(result.meta.nextCursor).toBeNull();
    });
  });
});
