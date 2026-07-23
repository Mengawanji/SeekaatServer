import { SectionService } from '../application/services/section.service';
import { ISectionRepository } from '../domain/repositories/section.repository.interface';
import { ICourseLookupRepository } from '../domain/repositories/course-lookup.repository.interface';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { SectionNotFoundException } from '../domain/exceptions/section-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('SectionService', () => {
  let service: SectionService;
  let sectionRepository: jest.Mocked<ISectionRepository>;
  let courseLookupRepository: jest.Mocked<ICourseLookupRepository>;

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
    };
    courseLookupRepository = {
      findById: jest.fn(),
    };
    service = new SectionService(sectionRepository, courseLookupRepository);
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
      });

      await expect(
        service.create('course-1', 'instructor-1', { title: 'x' }),
      ).rejects.toThrow(OwnershipViolationException);
    });

    it('delegates to the repository when owned by the caller', async () => {
      courseLookupRepository.findById.mockResolvedValue({
        id: 'course-1',
        instructorId: 'instructor-1',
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
});
