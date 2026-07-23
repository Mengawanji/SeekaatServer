import { CourseLevel, CourseStatus } from '@prisma/client';
import { CourseModerationService } from '../application/services/course-moderation.service';
import { ICourseRepository } from '../domain/repositories/course.repository.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { CoursePublishDecidedEvent } from '../domain/events/course-publish-decided.event';

describe('CourseModerationService', () => {
  let service: CourseModerationService;
  let courseRepository: jest.Mocked<ICourseRepository>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const course = {
    id: 'course-1',
    title: 'Intro to TypeScript',
    slug: 'intro-to-typescript',
    subtitle: null,
    description: 'Learn TypeScript from scratch',
    thumbnailUrl: null,
    priceCents: 1999,
    level: CourseLevel.BEGINNER,
    status: CourseStatus.IN_REVIEW,
    categoryId: 'category-1',
    instructorId: 'instructor-1',
    submittedAt: new Date(),
    reviewedAt: null,
    reviewedByAdminId: null,
    rejectionReason: null,
    publishedAt: null,
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  beforeEach(() => {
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
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;
    service = new CourseModerationService(courseRepository, eventPublisher);
  });

  describe('approve', () => {
    it('delegates to the repository and publishes CoursePublishDecidedEvent', async () => {
      const published = { ...course, status: CourseStatus.PUBLISHED };
      courseRepository.approve.mockResolvedValue(published);

      const result = await service.approve('course-1', 'admin-1');

      expect(courseRepository.approve).toHaveBeenCalledWith(
        'course-1',
        'admin-1',
      );
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new CoursePublishDecidedEvent('course-1', 'instructor-1', 'APPROVED'),
      );
      expect(result.status).toBe(CourseStatus.PUBLISHED);
    });

    it('propagates repository errors without publishing an event', async () => {
      const error = new Error('not in review');
      courseRepository.approve.mockRejectedValue(error);

      await expect(service.approve('course-1', 'admin-1')).rejects.toThrow(
        error,
      );
      expect(eventPublisher.publish).not.toHaveBeenCalled();
    });
  });

  describe('reject', () => {
    it('delegates to the repository and publishes CoursePublishDecidedEvent with the reason', async () => {
      const rejected = {
        ...course,
        status: CourseStatus.DRAFT,
        rejectionReason: 'Low quality',
      };
      courseRepository.reject.mockResolvedValue(rejected);

      const result = await service.reject('course-1', 'admin-1', 'Low quality');

      expect(courseRepository.reject).toHaveBeenCalledWith(
        'course-1',
        'admin-1',
        'Low quality',
      );
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new CoursePublishDecidedEvent(
          'course-1',
          'instructor-1',
          'REJECTED',
          'Low quality',
        ),
      );
      expect(result.status).toBe(CourseStatus.DRAFT);
    });
  });
});
