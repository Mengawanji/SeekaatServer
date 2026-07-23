import { EnrollmentAccessService } from '../application/services/enrollment-access.service';
import { IEnrollmentRepository } from '../domain/repositories/enrollment.repository.interface';
import { ICourseContentLookupRepository } from '../domain/repositories/course-content-lookup.repository.interface';
import { EnrollmentNotFoundException } from '../domain/exceptions/enrollment-not-found.exception';
import { LessonNotFoundException } from '../domain/exceptions/lesson-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('EnrollmentAccessService', () => {
  let service: EnrollmentAccessService;
  let enrollmentRepository: jest.Mocked<IEnrollmentRepository>;
  let courseContentLookupRepository: jest.Mocked<ICourseContentLookupRepository>;

  const baseEnrollment = {
    id: 'enrollment-1',
    studentId: 'student-1',
    courseId: 'course-1',
    purchaseId: 'purchase-1',
    enrolledAt: new Date(),
    completedAt: null,
  };

  beforeEach(() => {
    enrollmentRepository = {
      findById: jest.fn(),
      listByStudent: jest.fn(),
      createFromPurchase: jest.fn(),
      findCertificateContext: jest.fn(),
    };
    courseContentLookupRepository = {
      findLessonCourseRef: jest.fn(),
      countLessons: jest.fn(),
    };

    service = new EnrollmentAccessService(
      enrollmentRepository,
      courseContentLookupRepository,
    );
  });

  describe('requireOwnedEnrollment', () => {
    it('throws EnrollmentNotFoundException when the enrollment does not exist', async () => {
      enrollmentRepository.findById.mockResolvedValue(null);

      await expect(
        service.requireOwnedEnrollment('enrollment-1', 'student-1'),
      ).rejects.toThrow(EnrollmentNotFoundException);
    });

    it('throws OwnershipViolationException for a non-owning caller', async () => {
      enrollmentRepository.findById.mockResolvedValue(baseEnrollment);

      await expect(
        service.requireOwnedEnrollment('enrollment-1', 'someone-else'),
      ).rejects.toThrow(OwnershipViolationException);
    });

    it('returns the enrollment when owned by the caller', async () => {
      enrollmentRepository.findById.mockResolvedValue(baseEnrollment);

      const result = await service.requireOwnedEnrollment(
        'enrollment-1',
        'student-1',
      );
      expect(result).toBe(baseEnrollment);
    });
  });

  describe('requireLessonInCourse', () => {
    it('throws LessonNotFoundException when the lesson does not exist', async () => {
      courseContentLookupRepository.findLessonCourseRef.mockResolvedValue(null);

      await expect(
        service.requireLessonInCourse('course-1', 'lesson-1'),
      ).rejects.toThrow(LessonNotFoundException);
    });

    it('throws LessonNotFoundException when the lesson belongs to a different course', async () => {
      courseContentLookupRepository.findLessonCourseRef.mockResolvedValue({
        id: 'lesson-1',
        courseId: 'course-2',
      });

      await expect(
        service.requireLessonInCourse('course-1', 'lesson-1'),
      ).rejects.toThrow(LessonNotFoundException);
    });

    it('resolves when the lesson belongs to the course', async () => {
      courseContentLookupRepository.findLessonCourseRef.mockResolvedValue({
        id: 'lesson-1',
        courseId: 'course-1',
      });

      await expect(
        service.requireLessonInCourse('course-1', 'lesson-1'),
      ).resolves.toBeUndefined();
    });
  });
});
