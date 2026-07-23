import { ProgressService } from '../application/services/progress.service';
import { IProgressRepository } from '../domain/repositories/progress.repository.interface';
import { ICourseContentLookupRepository } from '../domain/repositories/course-content-lookup.repository.interface';
import { EnrollmentAccessService } from '../application/services/enrollment-access.service';
import { CertificateIssuanceService } from '../application/services/certificate-issuance.service';

describe('ProgressService', () => {
  let service: ProgressService;
  let progressRepository: jest.Mocked<IProgressRepository>;
  let courseContentLookupRepository: jest.Mocked<ICourseContentLookupRepository>;
  let enrollmentAccessService: jest.Mocked<EnrollmentAccessService>;
  let certificateIssuanceService: jest.Mocked<CertificateIssuanceService>;

  const baseEnrollment = {
    id: 'enrollment-1',
    studentId: 'student-1',
    courseId: 'course-1',
    purchaseId: 'purchase-1',
    enrolledAt: new Date(),
    completedAt: null,
  };

  const baseProgress = {
    id: 'progress-1',
    enrollmentId: 'enrollment-1',
    lessonId: 'lesson-1',
    isCompleted: false,
    lastPositionSec: null,
    completedAt: null,
    updatedAt: new Date(),
  };

  beforeEach(() => {
    progressRepository = {
      findByEnrollment: jest.fn(),
      upsertAndCheckCompletion: jest.fn(),
    };
    courseContentLookupRepository = {
      findLessonCourseRef: jest.fn(),
      countLessons: jest.fn(),
    };
    enrollmentAccessService = {
      requireOwnedEnrollment: jest.fn().mockResolvedValue(baseEnrollment),
      requireLessonInCourse: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<EnrollmentAccessService>;
    certificateIssuanceService = {
      issueForEnrollment: jest.fn(),
      sweepMissingCertificates: jest.fn(),
    } as unknown as jest.Mocked<CertificateIssuanceService>;

    service = new ProgressService(
      progressRepository,
      courseContentLookupRepository,
      enrollmentAccessService,
      certificateIssuanceService,
    );
  });

  describe('getByEnrollment', () => {
    it('computes progressPercentage from completed lessons over total lessons', async () => {
      courseContentLookupRepository.countLessons.mockResolvedValue(4);
      progressRepository.findByEnrollment.mockResolvedValue([
        { ...baseProgress, isCompleted: true },
        { ...baseProgress, id: 'progress-2', isCompleted: true },
        { ...baseProgress, id: 'progress-3', isCompleted: false },
      ]);

      const result = await service.getByEnrollment('enrollment-1', 'student-1');

      expect(result.totalLessons).toBe(4);
      expect(result.completedLessons).toBe(2);
      expect(result.progressPercentage).toBe(50);
      expect(result.lessons).toHaveLength(3);
    });

    it('returns 0% when the course has no lessons yet', async () => {
      courseContentLookupRepository.countLessons.mockResolvedValue(0);
      progressRepository.findByEnrollment.mockResolvedValue([]);

      const result = await service.getByEnrollment('enrollment-1', 'student-1');
      expect(result.progressPercentage).toBe(0);
    });
  });

  describe('updateProgress (exit criterion: exactly one Certificate)', () => {
    it('does not trigger certificate issuance for a partial completion', async () => {
      courseContentLookupRepository.countLessons.mockResolvedValue(3);
      progressRepository.upsertAndCheckCompletion.mockResolvedValue({
        progress: { ...baseProgress, isCompleted: true },
        justCompletedEnrollment: false,
      });

      await service.updateProgress('enrollment-1', 'student-1', 'lesson-1', {
        isCompleted: true,
      });

      expect(
        certificateIssuanceService.issueForEnrollment,
      ).not.toHaveBeenCalled();
    });

    it('issues a certificate exactly once when the repository reports justCompletedEnrollment', async () => {
      courseContentLookupRepository.countLessons.mockResolvedValue(3);
      progressRepository.upsertAndCheckCompletion.mockResolvedValue({
        progress: { ...baseProgress, isCompleted: true },
        justCompletedEnrollment: true,
      });

      await service.updateProgress('enrollment-1', 'student-1', 'lesson-1', {
        isCompleted: true,
      });

      expect(
        certificateIssuanceService.issueForEnrollment,
      ).toHaveBeenCalledTimes(1);
      expect(
        certificateIssuanceService.issueForEnrollment,
      ).toHaveBeenCalledWith('enrollment-1');
    });

    it("validates the lesson belongs to the enrollment's course before upserting", async () => {
      courseContentLookupRepository.countLessons.mockResolvedValue(3);
      progressRepository.upsertAndCheckCompletion.mockResolvedValue({
        progress: baseProgress,
        justCompletedEnrollment: false,
      });

      await service.updateProgress('enrollment-1', 'student-1', 'lesson-1', {
        lastPositionSec: 42,
      });

      expect(
        enrollmentAccessService.requireLessonInCourse,
      ).toHaveBeenCalledWith('course-1', 'lesson-1');
      expect(progressRepository.upsertAndCheckCompletion).toHaveBeenCalledWith(
        {
          enrollmentId: 'enrollment-1',
          lessonId: 'lesson-1',
          isCompleted: undefined,
          lastPositionSec: 42,
        },
        3,
      );
    });
  });
});
