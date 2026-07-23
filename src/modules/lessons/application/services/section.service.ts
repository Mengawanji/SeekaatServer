import { Inject, Injectable } from '@nestjs/common';
import {
  type ISectionRepository,
  SECTION_REPOSITORY,
} from '../../domain/repositories/section.repository.interface';
import {
  type ICourseLookupRepository,
  COURSE_LOOKUP_REPOSITORY,
} from '../../domain/repositories/course-lookup.repository.interface';
import { CourseNotFoundException } from '../../domain/exceptions/course-not-found.exception';
import { SectionNotFoundException } from '../../domain/exceptions/section-not-found.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import { CreateSectionDto } from '../dto/create-section.dto';
import { UpdateSectionDto } from '../dto/update-section.dto';
import { SectionResponseDto } from '../dto/section-response.dto';
import { toSectionResponseDto } from '../mappers/section.mapper';

/** Owns Section CRUD — sections are lesson containers (api-spec.md). */
@Injectable()
export class SectionService {
  constructor(
    @Inject(SECTION_REPOSITORY)
    private readonly sectionRepository: ISectionRepository,
    @Inject(COURSE_LOOKUP_REPOSITORY)
    private readonly courseLookupRepository: ICourseLookupRepository,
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
