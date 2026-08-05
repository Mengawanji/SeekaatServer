import { Inject, Injectable } from '@nestjs/common';
import { CourseStatus, Role } from '@prisma/client';
import {
  type ISectionRepository,
  SECTION_REPOSITORY,
} from '../../domain/repositories/section.repository.interface';
import {
  type ICourseLookupRepository,
  COURSE_LOOKUP_REPOSITORY,
} from '../../domain/repositories/course-lookup.repository.interface';
import {
  type ILessonRepository,
  LESSON_REPOSITORY,
} from '../../domain/repositories/lesson.repository.interface';
import { CourseNotFoundException } from '../../domain/exceptions/course-not-found.exception';
import { SectionNotFoundException } from '../../domain/exceptions/section-not-found.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import { CreateSectionDto } from '../dto/create-section.dto';
import { UpdateSectionDto } from '../dto/update-section.dto';
import { SectionResponseDto } from '../dto/section-response.dto';
import { CurriculumResponseDto } from '../dto/curriculum-response.dto';
import {
  toSectionResponseDto,
  toCurriculumResponseDto,
} from '../mappers/section.mapper';

export interface CurriculumViewer {
  sub: string;
  role: Role;
}

/** Owns Section CRUD — sections are lesson containers (api-spec.md). */
@Injectable()
export class SectionService {
  constructor(
    @Inject(SECTION_REPOSITORY)
    private readonly sectionRepository: ISectionRepository,
    @Inject(COURSE_LOOKUP_REPOSITORY)
    private readonly courseLookupRepository: ICourseLookupRepository,
    @Inject(LESSON_REPOSITORY)
    private readonly lessonRepository: ILessonRepository,
  ) {}

  async create(
    courseId: string,
    instructorId: string,
    dto: CreateSectionDto,
  ): Promise<SectionResponseDto> {
    const course = await this.courseLookupRepository.findById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }
    if (course.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }

    const section = await this.sectionRepository.create({
      courseId,
      title: dto.title,
      order: dto.order,
    });
    return toSectionResponseDto(section);
  }

  async update(
    sectionId: string,
    instructorId: string,
    dto: UpdateSectionDto,
  ): Promise<SectionResponseDto> {
    const section = await this.assertOwnership(sectionId, instructorId);
    const updated = await this.sectionRepository.update(section.id, dto);
    return toSectionResponseDto(updated);
  }

  async remove(sectionId: string, instructorId: string): Promise<void> {
    const section = await this.assertOwnership(sectionId, instructorId);
    await this.sectionRepository.delete(section.id);
  }

  /**
   * `GET /courses/:courseId/curriculum`: full section/lesson tree, gated the
   * same way as `courses`' `getBySlug` (published-only unless owner/admin) and
   * `lessons`' `LessonService.canView` (per-lesson `locked` unless
   * preview/enrolled/purchased/owner/admin). Titles/order are always visible
   * so the client can render lock icons — only lesson content itself
   * (`GET /lessons/:id`) enforces real access.
   */
  async getCourseCurriculum(
    courseId: string,
    viewer: CurriculumViewer | undefined,
  ): Promise<CurriculumResponseDto> {
    const course = await this.courseLookupRepository.findById(courseId);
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

    const hasAccess =
      isOwnerOrAdmin ||
      (!!viewer &&
        (await this.lessonRepository.hasEnrollmentOrPurchase(
          viewer.sub,
          courseId,
        )));

    const sections =
      await this.sectionRepository.findByCourseWithLessons(courseId);
    return toCurriculumResponseDto(sections, hasAccess);
  }

  private async assertOwnership(sectionId: string, instructorId: string) {
    const section = await this.sectionRepository.findByIdWithCourse(sectionId);
    if (!section) {
      throw new SectionNotFoundException();
    }
    if (section.course.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }
    return section;
  }
}
