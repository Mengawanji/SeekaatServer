import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';
import { CurriculumLessonDto } from './curriculum-lesson.dto';

@Exclude()
export class CurriculumSectionDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  title: string;

  @Expose()
  @ApiProperty()
  order: number;

  @Expose()
  @Type(() => CurriculumLessonDto)
  @ApiProperty({ type: [CurriculumLessonDto] })
  lessons: CurriculumLessonDto[];
}
