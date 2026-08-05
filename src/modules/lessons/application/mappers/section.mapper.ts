import { plainToInstance } from 'class-transformer';
import { Section } from '@prisma/client';
import { SectionResponseDto } from '../dto/section-response.dto';
import { SectionWithLessons } from '../../domain/repositories/section.repository.interface';
import { CurriculumResponseDto } from '../dto/curriculum-response.dto';

export function toSectionResponseDto(section: Section): SectionResponseDto {
  return plainToInstance(SectionResponseDto, section, {
    excludeExtraneousValues: true,
  });
}

/** `hasAccess` gates every non-preview lesson's `locked` flag at once (enrolled/purchased caller, owning instructor, or admin). */
export function toCurriculumResponseDto(
  sections: SectionWithLessons[],
  hasAccess: boolean,
): CurriculumResponseDto {
  return plainToInstance(
    CurriculumResponseDto,
    {
      sections: sections.map((section) => ({
        ...section,
        lessons: section.lessons.map((lesson) => ({
          ...lesson,
          locked: !lesson.isPreview && !hasAccess,
        })),
      })),
    },
    { excludeExtraneousValues: true },
  );
}
