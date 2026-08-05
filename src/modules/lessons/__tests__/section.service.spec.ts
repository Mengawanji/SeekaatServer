import { CourseStatus, Role } from '@prisma/client';
import { SectionService } from '../application/services/section.service';
import { ISectionRepository } from '../domain/repositories/section.repository.interface';
import { ICourseLookupRepository } from '../domain/repositories/course-lookup.repository.interface';
import { ILessonRepository } from '../domain/repositories/lesson.repository.interface';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { SectionNotFoundException } from '../domain/exceptions/section-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('SectionService', () => {
  let service: SectionService;
  let sectionRepository: jest.Mocked<ISectionRepository>;
  let courseLookupRepository: jest.Mocked<ICourseLookupRepository>;
  let lessonRepository: jest.Mocked<ILessonRepository>;

  const section = {
    id: 'section-1',
    courseId: 'course-1',
    title: 'Getting Started',
    order: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const sectionWithCourse = {
    ...section,
    course: { id: 'course-1', instructorId: 'instructor-1' },
  };

  beforeEach(() => {
    sectionRepository = {
      findById: jest.fn(),
      findByIdWithCourse: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findByCourseWithLessons: jest.fn(),
    };
    courseLookupRepository = {
      findById: jest.fn(),
    };
    lessonRepository = {
      findById: jest.fn(),
      findByIdWithContext: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      getAssetTranscripts: jest.fn(),
      hasEnrollmentOrPurchase: jest.fn(),
    };
    service = new SectionService(
      sectionRepository,
      courseLookupRepository,
      lessonRepository,
    );
  });

  describe('create', () => {
    it('throws CourseNotFoundException when the course does not exist', async () => {
      courseLookupRepository.findById.mockResolvedValue(null);

      await expect(
        service.create('course-1', 'instructor-1', { title: 'x' }),
      ).rejects.toThrow(CourseNotFoundException);
      expect(sectionRepository.create).not.toHaveBeenCalled();
    });

    it('throws OwnershipViolationException when the caller does not own the course', async () => {
      courseLookupRepository.findById.mockResolvedValue({
        id: 'course-1',
        instructorId: 'someone-else',
        status: CourseStatus.PUBLISHED,
      });

      await expect(
        service.create('course-1', 'instructor-1', { title: 'x' }),
      ).rejects.toThrow(OwnershipViolationException);
    });

    it('delegates to the repository when owned by the caller', async () => {
      courseLookupRepository.findById.mockResolvedValue({
        id: 'course-1',
        instructorId: 'instructor-1',
        status: CourseStatus.DRAFT,
      });
      sectionRepository.create.mockResolvedValue(section);

      const result = await service.create('course-1', 'instructor-1', {
        title: 'Getting Started',
      });

      expect(sectionRepository.create).toHaveBeenCalledWith({
        courseId: 'course-1',
        title: 'Getting Started',
        order: undefined,
      });
      expect(result.title).toBe('Getting Started');
    });
  });

  describe('update', () => {
    it('throws SectionNotFoundException when the section does not exist', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(null);

      await expect(
        service.update('section-1', 'instructor-1', { title: 'New' }),
      ).rejects.toThrow(SectionNotFoundException);
    });

    it('throws OwnershipViolationException for a non-owning instructor', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(sectionWithCourse);

      await expect(
        service.update('section-1', 'someone-else', { title: 'New' }),
      ).rejects.toThrow(OwnershipViolationException);
      expect(sectionRepository.update).not.toHaveBeenCalled();
    });

    it('updates when owned by the caller', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(sectionWithCourse);
      sectionRepository.update.mockResolvedValue({ ...section, title: 'New' });

      const result = await service.update('section-1', 'instructor-1', {
        title: 'New',
      });

      expect(sectionRepository.update).toHaveBeenCalledWith('section-1', {
        title: 'New',
      });
      expect(result.title).toBe('New');
    });
  });

  describe('remove', () => {
    it('throws SectionNotFoundException when the section does not exist', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(null);

      await expect(service.remove('section-1', 'instructor-1')).rejects.toThrow(
        SectionNotFoundException,
      );
    });

    it('throws OwnershipViolationException for a non-owning instructor', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(sectionWithCourse);

      await expect(service.remove('section-1', 'someone-else')).rejects.toThrow(
        OwnershipViolationException,
      );
      expect(sectionRepository.delete).not.toHaveBeenCalled();
    });

    it('deletes when owned by the caller', async () => {
      sectionRepository.findByIdWithCourse.mockResolvedValue(sectionWithCourse);

      await service.remove('section-1', 'instructor-1');

      expect(sectionRepository.delete).toHaveBeenCalledWith('section-1');
    });
  });

  describe('getCourseCurriculum', () => {
    const sectionsWithLessons = [
      {
        ...section,
        lessons: [
          {
            id: 'lesson-1',
            sectionId: 'section-1',
            title: 'Intro',
            order: 1,
            textContent: null,
            contentHash: null,
            durationSec: 120,
            isPreview: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          {
            id: 'lesson-2',
            sectionId: 'section-1',
            title: 'Deep dive',
            order: 2,
            textContent: null,
            contentHash: null,
            durationSec: 300,
            isPreview: false,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
      },
    ];

    it('throws CourseNotFoundException when the course does not exist', async () => {
      courseLookupRepository.findById.mockResolvedValue(null);

      await expect(
        service.getCourseCurriculum('course-1', undefined),
      ).rejects.toThrow(CourseNotFoundException);
    });

    it('throws CourseNotFoundException for a non-published course viewed by an outsider', async () => {
      courseLookupRepository.findById.mockResolvedValue({
        id: 'course-1',
        instructorId: 'instructor-1',
        status: CourseStatus.DRAFT,
      });

      await expect(
        service.getCourseCurriculum('course-1', {
          sub: 'someone-else',
          role: Role.STUDENT,
        }),
      ).rejects.toThrow(CourseNotFoundException);
    });

    it('locks non-preview lessons for an anonymous viewer', async () => {
      courseLookupRepository.findById.mockResolvedValue({
        id: 'course-1',
        instructorId: 'instructor-1',
        status: CourseStatus.PUBLISHED,
      });
      sectionRepository.findByCourseWithLessons.mockResolvedValue(
        sectionsWithLessons,
      );

      const result = await service.getCourseCurriculum('course-1', undefined);

      expect(lessonRepository.hasEnrollmentOrPurchase).not.toHaveBeenCalled();
      expect(result.sections[0].lessons[0].locked).toBe(false);
      expect(result.sections[0].lessons[1].locked).toBe(true);
    });

    it('unlocks every lesson for an enrolled/purchased student', async () => {
      courseLookupRepository.findById.mockResolvedValue({
        id: 'course-1',
        instructorId: 'instructor-1',
        status: CourseStatus.PUBLISHED,
      });
      sectionRepository.findByCourseWithLessons.mockResolvedValue(
        sectionsWithLessons,
      );
      lessonRepository.hasEnrollmentOrPurchase.mockResolvedValue(true);

      const result = await service.getCourseCurriculum('course-1', {
        sub: 'student-1',
        role: Role.STUDENT,
      });

      expect(lessonRepository.hasEnrollmentOrPurchase).toHaveBeenCalledWith(
        'student-1',
        'course-1',
      );
      expect(result.sections[0].lessons[1].locked).toBe(false);
    });

    it('unlocks every lesson for the owning instructor without checking enrollment', async () => {
      courseLookupRepository.findById.mockResolvedValue({
        id: 'course-1',
        instructorId: 'instructor-1',
        status: CourseStatus.DRAFT,
      });
      sectionRepository.findByCourseWithLessons.mockResolvedValue(
        sectionsWithLessons,
      );

      const result = await service.getCourseCurriculum('course-1', {
        sub: 'instructor-1',
        role: Role.INSTRUCTOR,
      });

      expect(lessonRepository.hasEnrollmentOrPurchase).not.toHaveBeenCalled();
      expect(result.sections[0].lessons[1].locked).toBe(false);
    });

    it('unlocks every lesson for an admin without checking enrollment', async () => {
      courseLookupRepository.findById.mockResolvedValue({
        id: 'course-1',
        instructorId: 'instructor-1',
        status: CourseStatus.PUBLISHED,
      });
      sectionRepository.findByCourseWithLessons.mockResolvedValue(
        sectionsWithLessons,
      );

      const result = await service.getCourseCurriculum('course-1', {
        sub: 'admin-1',
        role: Role.ADMIN,
      });

      expect(lessonRepository.hasEnrollmentOrPurchase).not.toHaveBeenCalled();
      expect(result.sections[0].lessons[1].locked).toBe(false);
    });
  });
});
