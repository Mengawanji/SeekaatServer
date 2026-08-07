import { Inject, Injectable } from '@nestjs/common';
import { CourseStatus, Role } from '@prisma/client';
import {
  type ICourseRepository,
  COURSE_REPOSITORY,
} from '../../domain/repositories/course.repository.interface';
import {
  type ICategoryRepository,
  CATEGORY_REPOSITORY,
} from '../../domain/repositories/category.repository.interface';
import { CourseNotFoundException } from '../../domain/exceptions/course-not-found.exception';
import { CourseEditLockedException } from '../../domain/exceptions/course-edit-locked.exception';
import { CategoryNotFoundException } from '../../domain/exceptions/category-not-found.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import { CreateCourseDto } from '../dto/create-course.dto';
import { UpdateCourseDto } from '../dto/update-course.dto';
import { ListCoursesQueryDto } from '../dto/list-courses-query.dto';
import { ListCoursesResponseDto } from '../dto/list-courses-response.dto';
import { CourseResponseDto } from '../dto/course-response.dto';
import { toCourseResponseDto } from '../mappers/course.mapper';
import { OffsetPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';

export interface CourseViewer {
  sub: string;
  role: Role;
}

/**
 * Owns the `Course` write path (create/update/submit-for-review/archive) and
 * the public catalog read path (list/search, get-by-slug). Admin
 * approve/reject moderation lives in `CourseModerationService` instead —
 * kept separate the same way `instructors` split its write path from its
 * analytics read path (architecture.md §3).
 */
@Injectable()
export class CourseService {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: ICourseRepository,
    @Inject(CATEGORY_REPOSITORY)
    private readonly categoryRepository: ICategoryRepository,
  ) {}

  async create(
    instructorId: string,
    dto: CreateCourseDto,
  ): Promise<CourseResponseDto> {
    await this.assertCategoryExists(dto.categoryId);

    const course = await this.courseRepository.create({
      ...dto,
      instructorId,
    });
    return toCourseResponseDto(course);
  }

  async update(
    courseId: string,
    instructorId: string,
    dto: UpdateCourseDto,
  ): Promise<CourseResponseDto> {
    const course = await this.courseRepository.findById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }
    if (course.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }
    if (course.status === CourseStatus.IN_REVIEW) {
      throw new CourseEditLockedException();
    }
    if (dto.categoryId) {
      await this.assertCategoryExists(dto.categoryId);
    }

    const updated = await this.courseRepository.update(courseId, dto);
    return toCourseResponseDto(updated);
  }

  async getBySlug(
    slug: string,
    viewer: CourseViewer | undefined,
  ): Promise<CourseResponseDto> {
    const course = await this.courseRepository.findBySlug(slug);
    if (!course) {
      throw new CourseNotFoundException();
    }

    const isOwnerOrAdmin =
      !!viewer &&
      (viewer.role === Role.ADMIN || viewer.sub === course.instructorId);
    if (course.status !== CourseStatus.PUBLISHED && !isOwnerOrAdmin) {
      // Don't confirm existence of a non-published course to an unauthorized caller.
      throw new CourseNotFoundException();
    }

    return toCourseResponseDto(course);
  }

  async list(
    query: ListCoursesQueryDto,
    viewer: CourseViewer | undefined,
  ): Promise<ListCoursesResponseDto> {
    const { page, limit, categoryId, level, minPrice, maxPrice, q } = query;
    const { instructorId, status } = this.resolveListScope(viewer, query);
    const { data, total } = await this.courseRepository.search(
      { categoryId, level, minPrice, maxPrice, q, instructorId, status },
      page,
      limit,
    );

    return new ListCoursesResponseDto(
      data.map(toCourseResponseDto),
      new OffsetPaginationMetaDto(page, limit, total),
    );
  }

  /**
   * Permission boundary for `GET /courses`'s `instructorId`/`mine`/`status`
   * params (§12 Risk #2). Lives here, not in the controller, so it can't be
   * bypassed by a future caller of `list()`. An admin may combine
   * `instructorId`+`status` freely (the course review queue uses
   * `status=IN_REVIEW` with no `instructorId` to see all pending courses).
   * An instructor may see their own non-published courses via `mine=true`
   * or `instructorId=<own id>`. Every other combination — unauthenticated,
   * STUDENT, or an instructor targeting someone else's `instructorId` — is
   * forced to `status=PUBLISHED` so a non-owning, non-admin caller can never
   * see another instructor's DRAFT/IN_REVIEW/ARCHIVED courses.
   */
  private resolveListScope(
    viewer: CourseViewer | undefined,
    query: Pick<ListCoursesQueryDto, 'instructorId' | 'mine' | 'status'>,
  ): { instructorId: string | undefined; status: CourseStatus | undefined } {
    const { instructorId, mine, status } = query;

    if (viewer?.role === Role.ADMIN) {
      return { instructorId, status };
    }

    if (viewer?.role === Role.INSTRUCTOR) {
      const targetsOwnCourses = mine === true || instructorId === viewer.sub;
      if (targetsOwnCourses) {
        return { instructorId: viewer.sub, status };
      }
    }

    return { instructorId, status: CourseStatus.PUBLISHED };
  }

  async submitForReview(
    courseId: string,
    instructorId: string,
  ): Promise<CourseResponseDto> {
    const course = await this.courseRepository.findById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }
    if (course.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }

    const updated = await this.courseRepository.submitForReview(courseId);
    return toCourseResponseDto(updated);
  }

  async archive(
    courseId: string,
    caller: CourseViewer,
  ): Promise<CourseResponseDto> {
    const course = await this.courseRepository.findById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }
    if (caller.role !== Role.ADMIN && course.instructorId !== caller.sub) {
      throw new OwnershipViolationException();
    }

    const updated = await this.courseRepository.archive(courseId, caller.sub);
    return toCourseResponseDto(updated);
  }

  private async assertCategoryExists(categoryId: string): Promise<void> {
    const category = await this.categoryRepository.findById(categoryId);
    if (!category) {
      throw new CategoryNotFoundException();
    }
  }
}
