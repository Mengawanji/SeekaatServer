import { Role } from '@prisma/client';
import { LessonService } from '../application/services/lesson.service';
import { ILessonRepository } from '../domain/repositories/lesson.repository.interface';
import { ISectionRepository } from '../domain/repositories/section.repository.interface';
import { IAssetUrlSigner } from '../../uploads/infrastructure/external/cloudfront/asset-url-signer.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { LessonContentUpdatedEvent } from '../domain/events/lesson-content-updated.event';
import { SectionNotFoundException } from '../domain/exceptions/section-not-found.exception';
import { LessonNotFoundException } from '../domain/exceptions/lesson-not-found.exception';
import { LessonAccessDeniedException } from '../domain/exceptions/lesson-access-denied.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';
import { computeContentHash } from '../../../utils/content-hash.util';

describe('LessonService', () => {
  let service: LessonService;
  let lessonRepository: jest.Mocked<ILessonRepository>;
  let sectionRepository: jest.Mocked<ISectionRepository>;
  let assetUrlSigner: jest.Mocked<IAssetUrlSigner>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const baseLesson = {
    id: 'lesson-1',
    sectionId: 'section-1',
    title: 'What is TypeScript?',
    order: 1,
    textContent: 'Original content',
    contentHash: computeContentHash(['Original content']),
    durationSec: null,
    isPreview: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const lessonContext = {
    ...baseLesson,
    section: { id: 'section-1', courseId: 'course-1' },
    course: { id: 'course-1', instructorId: 'instructor-1' },
    assets: [],
  };

  const sectionWithCourse = {
    id: 'section-1',
    courseId: 'course-1',
    title: 'Section 1',
    order: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    course: { id: 'course-1', instructorId: 'instructor-1' },
  };

  beforeEach(() => {
    lessonRepository = {
      findById: jest.fn(),
      findByIdWithContext: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      getAssetTranscripts: jest.fn().mockResolvedValue([]),
      hasEnrollmentOrPurchase: jest.fn(),
    };
    sectionRepository = {
      findById: jest.fn(),
      findByIdWithCourse: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findByCourseWithLessons: jest.fn(),
    };
    assetUrlSigner = {
      sign: jest.fn().mockReturnValue('https://signed.example/x'),
    };
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;

    service = new LessonService(
      lessonRepository,
      sectionRepository,
      assetUrlSigner,
      eventPublisher,
    );
  });

  describe('create', () => {
    it('throws SectionNotFoundException when the section does not exist', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(null);

      await expect(
        service.create('section-1', 'instructor-1', { title: 'x' }),
      ).rejects.toThrow(SectionNotFoundException);
      expect(lessonRepository.create).not.toHaveBeenCalled();
    });

    it('throws OwnershipViolationException for a non-owning instructor', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(sectionWithCourse);

      await expect(
        service.create('section-1', 'someone-else', { title: 'x' }),
      ).rejects.toThrow(OwnershipViolationException);
    });

    it('creates the lesson and always publishes exactly one event (new content is inherently a meaningful change)', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(sectionWithCourse);
      lessonRepository.create.mockResolvedValue(baseLesson);

      const result = await service.create('section-1', 'instructor-1', {
        title: 'What is TypeScript?',
        textContent: 'Original content',
      });

      expect(lessonRepository.create).toHaveBeenCalledWith({
        sectionId: 'section-1',
        title: 'What is TypeScript?',
        order: undefined,
        textContent: 'Original content',
        isPreview: undefined,
        contentHash: computeContentHash(['Original content']),
      });
      expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new LessonContentUpdatedEvent('lesson-1', 'course-1'),
      );
      expect(result.assets).toEqual([]);
    });
  });

  describe('update (exit criterion: exactly one event per meaningful change)', () => {
    it('throws LessonNotFoundException when the lesson does not exist', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(null);

      await expect(
        service.update('lesson-1', 'instructor-1', { title: 'New' }),
      ).rejects.toThrow(LessonNotFoundException);
    });

    it('throws OwnershipViolationException for a non-owning instructor', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);

      await expect(
        service.update('lesson-1', 'someone-else', { title: 'New' }),
      ).rejects.toThrow(OwnershipViolationException);
      expect(lessonRepository.update).not.toHaveBeenCalled();
    });

    it('does not recompute the hash or publish when textContent is omitted', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);
      lessonRepository.update.mockResolvedValue({
        ...baseLesson,
        title: 'New title',
      });

      await service.update('lesson-1', 'instructor-1', { title: 'New title' });

      expect(lessonRepository.update).toHaveBeenCalledWith('lesson-1', {
        title: 'New title',
        order: undefined,
        textContent: undefined,
        isPreview: undefined,
        contentHash: undefined,
      });
      expect(eventPublisher.publish).not.toHaveBeenCalled();
    });

    it('does not publish when textContent is resubmitted unchanged', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);
      lessonRepository.update.mockResolvedValue(baseLesson);

      await service.update('lesson-1', 'instructor-1', {
        textContent: 'Original content', // identical to the stored value
      });

      expect(lessonRepository.update).toHaveBeenCalledWith('lesson-1', {
        title: undefined,
        order: undefined,
        textContent: 'Original content',
        isPreview: undefined,
        contentHash: undefined, // unchanged hash is never passed through
      });
      expect(eventPublisher.publish).not.toHaveBeenCalled();
    });

    it('recomputes the hash and publishes exactly once when textContent actually changes', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);
      const newHash = computeContentHash(['Updated content']);
      lessonRepository.update.mockResolvedValue({
        ...baseLesson,
        textContent: 'Updated content',
        contentHash: newHash,
      });

      await service.update('lesson-1', 'instructor-1', {
        textContent: 'Updated content',
      });

      expect(lessonRepository.update).toHaveBeenCalledWith('lesson-1', {
        title: undefined,
        order: undefined,
        textContent: 'Updated content',
        isPreview: undefined,
        contentHash: newHash,
      });
      expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new LessonContentUpdatedEvent('lesson-1', 'course-1'),
      );
    });

    it('incorporates existing asset transcripts into the hash formula', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);
      lessonRepository.getAssetTranscripts.mockResolvedValue([
        'transcript text',
      ]);
      lessonRepository.update.mockResolvedValue(baseLesson);

      await service.update('lesson-1', 'instructor-1', {
        textContent: 'Original content',
      });

      const expectedHash = computeContentHash([
        'Original content',
        'transcript text',
      ]);
      expect(lessonRepository.update).toHaveBeenCalledWith(
        'lesson-1',
        expect.objectContaining({ contentHash: expectedHash }),
      );
      expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
    });
  });

  describe('getById (visibility)', () => {
    it('throws LessonNotFoundException when the lesson does not exist', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(null);

      await expect(service.getById('lesson-1', undefined)).rejects.toThrow(
        LessonNotFoundException,
      );
    });

    it('allows anonymous access when isPreview is true', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue({
        ...lessonContext,
        isPreview: true,
      });

      const result = await service.getById('lesson-1', undefined);
      expect(result.id).toBe('lesson-1');
    });

    it('denies an unauthenticated caller when not preview', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);

      await expect(service.getById('lesson-1', undefined)).rejects.toThrow(
        LessonAccessDeniedException,
      );
    });

    it('denies an authenticated but unenrolled student', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);
      lessonRepository.hasEnrollmentOrPurchase.mockResolvedValue(false);

      await expect(
        service.getById('lesson-1', { sub: 'student-1', role: Role.STUDENT }),
      ).rejects.toThrow(LessonAccessDeniedException);
    });

    it('allows an enrolled student', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);
      lessonRepository.hasEnrollmentOrPurchase.mockResolvedValue(true);

      const result = await service.getById('lesson-1', {
        sub: 'student-1',
        role: Role.STUDENT,
      });
      expect(result.id).toBe('lesson-1');
    });

    it('allows the owning instructor regardless of enrollment', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);

      const result = await service.getById('lesson-1', {
        sub: 'instructor-1',
        role: Role.INSTRUCTOR,
      });
      expect(result.id).toBe('lesson-1');
      expect(lessonRepository.hasEnrollmentOrPurchase).not.toHaveBeenCalled();
    });

    it('allows an admin regardless of enrollment', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);

      const result = await service.getById('lesson-1', {
        sub: 'admin-1',
        role: Role.ADMIN,
      });
      expect(result.id).toBe('lesson-1');
    });
  });

  describe('remove', () => {
    it('throws LessonNotFoundException when the lesson does not exist', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(null);

      await expect(service.remove('lesson-1', 'instructor-1')).rejects.toThrow(
        LessonNotFoundException,
      );
    });

    it('throws OwnershipViolationException for a non-owning instructor', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);

      await expect(service.remove('lesson-1', 'someone-else')).rejects.toThrow(
        OwnershipViolationException,
      );
      expect(lessonRepository.delete).not.toHaveBeenCalled();
    });

    it('deletes when owned by the caller', async () => {
      lessonRepository.findByIdWithContext.mockResolvedValue(lessonContext);

      await service.remove('lesson-1', 'instructor-1');

      expect(lessonRepository.delete).toHaveBeenCalledWith('lesson-1');
    });
  });
});
