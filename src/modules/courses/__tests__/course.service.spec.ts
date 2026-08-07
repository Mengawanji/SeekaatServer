import { CourseLevel, CourseStatus, Role } from '@prisma/client';
import { CourseService } from '../application/services/course.service';
import { ICourseRepository } from '../domain/repositories/course.repository.interface';
import { ICategoryRepository } from '../domain/repositories/category.repository.interface';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { CourseEditLockedException } from '../domain/exceptions/course-edit-locked.exception';
import { CategoryNotFoundException } from '../domain/exceptions/category-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('CourseService', () => {
  let service: CourseService;
  let courseRepository: jest.Mocked<ICourseRepository>;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

  const course = {
    id: 'course-1',
    title: 'Intro to TypeScript',
    slug: 'intro-to-typescript',
    subtitle: null,
    description: 'Learn TypeScript from scratch',
    thumbnailUrl: null,
    priceCents: 1999,
    level: CourseLevel.BEGINNER,
    status: CourseStatus.DRAFT,
    categoryId: 'category-1',
    instructorId: 'instructor-1',
    submittedAt: null,
    reviewedAt: null,
    reviewedByAdminId: null,
    rejectionReason: null,
    publishedAt: null,
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  const category = {
    id: 'category-1',
    name: 'Programming',
    slug: 'programming',
    description: null,
    createdAt: new Date(),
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
    categoryRepository = {
      findAll: jest.fn(),
      findById: jest.fn(),
      findByName: jest.fn(),
      create: jest.fn(),
    };
    service = new CourseService(courseRepository, categoryRepository);
  });

  describe('create', () => {
    it('validates the category exists, then delegates to the repository', async () => {
      categoryRepository.findById.mockResolvedValue(category);
      courseRepository.create.mockResolvedValue(course);

      const result = await service.create('instructor-1', {
        title: 'Intro to TypeScript',
        description: 'Learn TypeScript from scratch',
        priceCents: 1999,
        categoryId: 'category-1',
      });

      expect(categoryRepository.findById).toHaveBeenCalledWith('category-1');
      expect(courseRepository.create).toHaveBeenCalledWith({
        title: 'Intro to TypeScript',
        description: 'Learn TypeScript from scratch',
        priceCents: 1999,
        categoryId: 'category-1',
        instructorId: 'instructor-1',
      });
      expect(result.slug).toBe('intro-to-typescript');
    });

    it('throws CategoryNotFoundException when categoryId is invalid', async () => {
      categoryRepository.findById.mockResolvedValue(null);

      await expect(
        service.create('instructor-1', {
          title: 'x',
          description: 'y',
          priceCents: 0,
          categoryId: 'missing',
        }),
      ).rejects.toThrow(CategoryNotFoundException);
      expect(courseRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('throws CourseNotFoundException when the course does not exist', async () => {
      courseRepository.findById.mockResolvedValue(null);

      await expect(
        service.update('course-1', 'instructor-1', {}),
      ).rejects.toThrow(CourseNotFoundException);
    });

    it('throws OwnershipViolationException when the caller does not own the course', async () => {
      courseRepository.findById.mockResolvedValue(course);

      await expect(
        service.update('course-1', 'someone-else', {}),
      ).rejects.toThrow(OwnershipViolationException);
    });

    it('throws CourseEditLockedException while IN_REVIEW', async () => {
      courseRepository.findById.mockResolvedValue({
        ...course,
        status: CourseStatus.IN_REVIEW,
      });

      await expect(
        service.update('course-1', 'instructor-1', { title: 'New' }),
      ).rejects.toThrow(CourseEditLockedException);
    });

    it('validates a newly-provided categoryId', async () => {
      courseRepository.findById.mockResolvedValue(course);
      categoryRepository.findById.mockResolvedValue(null);

      await expect(
        service.update('course-1', 'instructor-1', { categoryId: 'missing' }),
      ).rejects.toThrow(CategoryNotFoundException);
      expect(courseRepository.update).not.toHaveBeenCalled();
    });

    it('updates when DRAFT and owned by the caller', async () => {
      courseRepository.findById.mockResolvedValue(course);
      courseRepository.update.mockResolvedValue({
        ...course,
        title: 'Updated title',
      });

      const result = await service.update('course-1', 'instructor-1', {
        title: 'Updated title',
      });

      expect(courseRepository.update).toHaveBeenCalledWith('course-1', {
        title: 'Updated title',
      });
      expect(result.title).toBe('Updated title');
    });

    it('allows updating a PUBLISHED course (edits are live, not blocked)', async () => {
      courseRepository.findById.mockResolvedValue({
        ...course,
        status: CourseStatus.PUBLISHED,
      });
      courseRepository.update.mockResolvedValue({
        ...course,
        status: CourseStatus.PUBLISHED,
        title: 'Updated',
      });

      await expect(
        service.update('course-1', 'instructor-1', { title: 'Updated' }),
      ).resolves.toBeDefined();
    });
  });

  describe('getBySlug', () => {
    it('returns a PUBLISHED course to an anonymous caller', async () => {
      courseRepository.findBySlug.mockResolvedValue({
        ...course,
        status: CourseStatus.PUBLISHED,
      });

      const result = await service.getBySlug('intro-to-typescript', undefined);
      expect(result.slug).toBe('intro-to-typescript');
    });

    it('throws CourseNotFoundException for a missing course', async () => {
      courseRepository.findBySlug.mockResolvedValue(null);

      await expect(service.getBySlug('missing', undefined)).rejects.toThrow(
        CourseNotFoundException,
      );
    });

    it('hides a non-PUBLISHED course from an anonymous caller (404, not 403)', async () => {
      courseRepository.findBySlug.mockResolvedValue(course); // status DRAFT

      await expect(
        service.getBySlug('intro-to-typescript', undefined),
      ).rejects.toThrow(CourseNotFoundException);
    });

    it('hides a non-PUBLISHED course from an unrelated authenticated caller', async () => {
      courseRepository.findBySlug.mockResolvedValue(course);

      await expect(
        service.getBySlug('intro-to-typescript', {
          sub: 'someone-else',
          role: Role.STUDENT,
        }),
      ).rejects.toThrow(CourseNotFoundException);
    });

    it('reveals a non-PUBLISHED course to the owning instructor', async () => {
      courseRepository.findBySlug.mockResolvedValue(course);

      const result = await service.getBySlug('intro-to-typescript', {
        sub: 'instructor-1',
        role: Role.INSTRUCTOR,
      });
      expect(result.id).toBe('course-1');
    });

    it('reveals a non-PUBLISHED course to an admin', async () => {
      courseRepository.findBySlug.mockResolvedValue(course);

      const result = await service.getBySlug('intro-to-typescript', {
        sub: 'admin-1',
        role: Role.ADMIN,
      });
      expect(result.id).toBe('course-1');
    });
  });

  describe('list', () => {
    it('maps filters/pagination through to the repository and wraps the offset envelope', async () => {
      courseRepository.search.mockResolvedValue({ data: [course], total: 1 });

      const result = await service.list(
        {
          page: 1,
          limit: 20,
          categoryId: 'category-1',
          q: 'typescript',
        },
        undefined,
      );

      expect(courseRepository.search).toHaveBeenCalledWith(
        {
          categoryId: 'category-1',
          level: undefined,
          minPrice: undefined,
          maxPrice: undefined,
          q: 'typescript',
          instructorId: undefined,
          status: CourseStatus.PUBLISHED,
        },
        1,
        20,
      );
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });

    it('forces status=PUBLISHED for an anonymous caller regardless of a requested status', async () => {
      courseRepository.search.mockResolvedValue({ data: [], total: 0 });

      await service.list(
        { page: 1, limit: 20, status: CourseStatus.IN_REVIEW },
        undefined,
      );

      expect(courseRepository.search).toHaveBeenCalledWith(
        expect.objectContaining({ status: CourseStatus.PUBLISHED }),
        1,
        20,
      );
    });

    it('forces status=PUBLISHED for a STUDENT regardless of status/instructorId/mine', async () => {
      courseRepository.search.mockResolvedValue({ data: [], total: 0 });

      await service.list(
        {
          page: 1,
          limit: 20,
          status: CourseStatus.DRAFT,
          instructorId: 'instructor-1',
          mine: true,
        },
        { sub: 'student-1', role: Role.STUDENT },
      );

      expect(courseRepository.search).toHaveBeenCalledWith(
        expect.objectContaining({
          status: CourseStatus.PUBLISHED,
          instructorId: 'instructor-1',
        }),
        1,
        20,
      );
    });

    it('scopes to the caller with mine=true, exposing non-published statuses', async () => {
      courseRepository.search.mockResolvedValue({ data: [], total: 0 });

      await service.list(
        { page: 1, limit: 20, mine: true, status: CourseStatus.DRAFT },
        { sub: 'instructor-1', role: Role.INSTRUCTOR },
      );

      expect(courseRepository.search).toHaveBeenCalledWith(
        expect.objectContaining({
          instructorId: 'instructor-1',
          status: CourseStatus.DRAFT,
        }),
        1,
        20,
      );
    });

    it('lets an instructor pass their own id via instructorId with the same effect as mine=true', async () => {
      courseRepository.search.mockResolvedValue({ data: [], total: 0 });

      await service.list(
        { page: 1, limit: 20, instructorId: 'instructor-1' },
        { sub: 'instructor-1', role: Role.INSTRUCTOR },
      );

      expect(courseRepository.search).toHaveBeenCalledWith(
        expect.objectContaining({
          instructorId: 'instructor-1',
          status: undefined,
        }),
        1,
        20,
      );
    });

    it("does not expose another instructor's non-published courses via instructorId", async () => {
      courseRepository.search.mockResolvedValue({ data: [], total: 0 });

      await service.list(
        {
          page: 1,
          limit: 20,
          instructorId: 'someone-else',
          status: CourseStatus.IN_REVIEW,
        },
        { sub: 'instructor-1', role: Role.INSTRUCTOR },
      );

      expect(courseRepository.search).toHaveBeenCalledWith(
        expect.objectContaining({
          instructorId: 'someone-else',
          status: CourseStatus.PUBLISHED,
        }),
        1,
        20,
      );
    });

    it('lets an admin filter status=IN_REVIEW across all instructors', async () => {
      courseRepository.search.mockResolvedValue({ data: [], total: 0 });

      await service.list(
        { page: 1, limit: 20, status: CourseStatus.IN_REVIEW },
        { sub: 'admin-1', role: Role.ADMIN },
      );

      expect(courseRepository.search).toHaveBeenCalledWith(
        expect.objectContaining({
          instructorId: undefined,
          status: CourseStatus.IN_REVIEW,
        }),
        1,
        20,
      );
    });

    it('lets an admin combine instructorId+status for any instructor', async () => {
      courseRepository.search.mockResolvedValue({ data: [], total: 0 });

      await service.list(
        {
          page: 1,
          limit: 20,
          instructorId: 'instructor-1',
          status: CourseStatus.DRAFT,
        },
        { sub: 'admin-1', role: Role.ADMIN },
      );

      expect(courseRepository.search).toHaveBeenCalledWith(
        expect.objectContaining({
          instructorId: 'instructor-1',
          status: CourseStatus.DRAFT,
        }),
        1,
        20,
      );
    });
  });

  describe('submitForReview', () => {
    it('throws CourseNotFoundException when the course does not exist', async () => {
      courseRepository.findById.mockResolvedValue(null);

      await expect(
        service.submitForReview('course-1', 'instructor-1'),
      ).rejects.toThrow(CourseNotFoundException);
    });

    it('throws OwnershipViolationException for a non-owning instructor', async () => {
      courseRepository.findById.mockResolvedValue(course);

      await expect(
        service.submitForReview('course-1', 'someone-else'),
      ).rejects.toThrow(OwnershipViolationException);
      expect(courseRepository.submitForReview).not.toHaveBeenCalled();
    });

    it('delegates to the repository when owned by the caller', async () => {
      courseRepository.findById.mockResolvedValue(course);
      courseRepository.submitForReview.mockResolvedValue({
        ...course,
        status: CourseStatus.IN_REVIEW,
      });

      const result = await service.submitForReview('course-1', 'instructor-1');
      expect(courseRepository.submitForReview).toHaveBeenCalledWith('course-1');
      expect(result.status).toBe(CourseStatus.IN_REVIEW);
    });
  });

  describe('archive', () => {
    it('throws CourseNotFoundException when the course does not exist', async () => {
      courseRepository.findById.mockResolvedValue(null);

      await expect(
        service.archive('course-1', {
          sub: 'instructor-1',
          role: Role.INSTRUCTOR,
        }),
      ).rejects.toThrow(CourseNotFoundException);
    });

    it('throws OwnershipViolationException for a non-owning instructor', async () => {
      courseRepository.findById.mockResolvedValue(course);

      await expect(
        service.archive('course-1', {
          sub: 'someone-else',
          role: Role.INSTRUCTOR,
        }),
      ).rejects.toThrow(OwnershipViolationException);
      expect(courseRepository.archive).not.toHaveBeenCalled();
    });

    it('allows the owning instructor to archive', async () => {
      courseRepository.findById.mockResolvedValue(course);
      courseRepository.archive.mockResolvedValue({
        ...course,
        status: CourseStatus.ARCHIVED,
      });

      const result = await service.archive('course-1', {
        sub: 'instructor-1',
        role: Role.INSTRUCTOR,
      });
      expect(courseRepository.archive).toHaveBeenCalledWith(
        'course-1',
        'instructor-1',
      );
      expect(result.status).toBe(CourseStatus.ARCHIVED);
    });

    it('allows an admin to archive any course, bypassing the ownership check', async () => {
      courseRepository.findById.mockResolvedValue(course);
      courseRepository.archive.mockResolvedValue({
        ...course,
        status: CourseStatus.ARCHIVED,
      });

      const result = await service.archive('course-1', {
        sub: 'admin-1',
        role: Role.ADMIN,
      });
      expect(courseRepository.archive).toHaveBeenCalledWith(
        'course-1',
        'admin-1',
      );
      expect(result.status).toBe(CourseStatus.ARCHIVED);
    });
  });
});
