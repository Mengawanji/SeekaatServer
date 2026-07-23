import { CourseLevel, CourseStatus } from '@prisma/client';
import { ReviewService } from '../application/services/review.service';
import { IReviewRepository } from '../domain/repositories/review.repository.interface';
import { ICourseRepository } from '../domain/repositories/course.repository.interface';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { ReviewNotEligibleException } from '../domain/exceptions/review-not-eligible.exception';

describe('ReviewService', () => {
  let service: ReviewService;
  let reviewRepository: jest.Mocked<IReviewRepository>;
  let courseRepository: jest.Mocked<ICourseRepository>;

  const course = {
    id: 'course-1',
    title: 'Intro to TypeScript',
    slug: 'intro-to-typescript',
    subtitle: null,
    description: 'Learn TypeScript from scratch',
    thumbnailUrl: null,
    priceCents: 1999,
    level: CourseLevel.BEGINNER,
    status: CourseStatus.PUBLISHED,
    categoryId: 'category-1',
    instructorId: 'instructor-1',
    submittedAt: null,
    reviewedAt: null,
    reviewedByAdminId: null,
    rejectionReason: null,
    publishedAt: new Date(),
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  const review = {
    id: 'review-1',
    courseId: 'course-1',
    studentId: 'student-1',
    rating: 5,
    comment: 'Great course',
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  beforeEach(() => {
    reviewRepository = {
      hasPurchaseOrEnrollment: jest.fn(),
      create: jest.fn(),
      findByCourse: jest.fn(),
      findById: jest.fn(),
      softDelete: jest.fn(),
    };
    courseRepository = {
      findById: jest.fn(),
      findBySlug: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      search: jest.fn(),
      countLessons: jest.fn(),
      submitForReview: jest.fn(),
      approve: jest.fn(),
      reject: jest.fn(),
      archive: jest.fn(),
    };
    service = new ReviewService(reviewRepository, courseRepository);
  });

  describe('create', () => {
    it('throws CourseNotFoundException when the course does not exist', async () => {
      courseRepository.findById.mockResolvedValue(null);

      await expect(
        service.create('course-1', 'student-1', { rating: 5 }),
      ).rejects.toThrow(CourseNotFoundException);
      expect(reviewRepository.hasPurchaseOrEnrollment).not.toHaveBeenCalled();
    });

    it('throws ReviewNotEligibleException when the caller has no purchase/enrollment', async () => {
      courseRepository.findById.mockResolvedValue(course);
      reviewRepository.hasPurchaseOrEnrollment.mockResolvedValue(false);

      await expect(
        service.create('course-1', 'student-1', { rating: 5 }),
      ).rejects.toThrow(ReviewNotEligibleException);
      expect(reviewRepository.create).not.toHaveBeenCalled();
    });

    it('creates the review when eligible', async () => {
      courseRepository.findById.mockResolvedValue(course);
      reviewRepository.hasPurchaseOrEnrollment.mockResolvedValue(true);
      reviewRepository.create.mockResolvedValue(review);

      const result = await service.create('course-1', 'student-1', {
        rating: 5,
        comment: 'Great course',
      });

      expect(reviewRepository.create).toHaveBeenCalledWith(
        'course-1',
        'student-1',
        { rating: 5, comment: 'Great course' },
      );
      expect(result.rating).toBe(5);
    });
  });

  describe('listByCourse', () => {
    it('maps cursor pagination through to the repository and wraps the envelope', async () => {
      reviewRepository.findByCourse.mockResolvedValue({
        data: [review],
        nextCursor: 'review-1',
      });

      const result = await service.listByCourse('course-1', {
        cursor: undefined,
        limit: 20,
      });

      expect(reviewRepository.findByCourse).toHaveBeenCalledWith(
        'course-1',
        undefined,
        20,
      );
      expect(result.data).toHaveLength(1);
      expect(result.meta.nextCursor).toBe('review-1');
    });
  });

  describe('remove', () => {
    it('delegates to the repository and returns a confirmation message', async () => {
      reviewRepository.softDelete.mockResolvedValue({
        ...review,
        deletedAt: new Date(),
      });

      const result = await service.remove('review-1', 'admin-1');

      expect(reviewRepository.softDelete).toHaveBeenCalledWith(
        'review-1',
        'admin-1',
      );
      expect(result.message).toBeTruthy();
    });
  });
});
