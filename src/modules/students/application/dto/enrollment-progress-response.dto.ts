import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { LessonProgressDto } from './lesson-progress.dto';

/** `GET /enrollments/:id/progress` response (api-spec.md; ownership-checked). */
export class EnrollmentProgressResponseDto {
  @ApiProperty()
  enrollmentId: string;

  @ApiProperty()
  totalLessons: number;

  @ApiProperty()
  completedLessons: number;

  /** `completedLessons / totalLessons * 100`, rounded to 2dp; 0 when the course has no lessons yet. */
  @ApiProperty()
  progressPercentage: number;

  @Type(() => LessonProgressDto)
  @ApiProperty({ type: [LessonProgressDto] })
  lessons: LessonProgressDto[];

  constructor(
    enrollmentId: string,
    totalLessons: number,
    completedLessons: number,
    lessons: LessonProgressDto[],
  ) {
    this.enrollmentId = enrollmentId;
    this.totalLessons = totalLessons;
    this.completedLessons = completedLessons;
    this.progressPercentage =
      totalLessons === 0
        ? 0
        : Math.round((completedLessons / totalLessons) * 10000) / 100;
    this.lessons = lessons;
  }
}
