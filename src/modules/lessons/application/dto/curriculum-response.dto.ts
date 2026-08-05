import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';
import { CurriculumSectionDto } from './curriculum-section.dto';

/** `GET /courses/:courseId/curriculum` response. */
@Exclude()
export class CurriculumResponseDto {
  @Expose()
  @Type(() => CurriculumSectionDto)
  @ApiProperty({ type: [CurriculumSectionDto] })
  sections: CurriculumSectionDto[];
}
