import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';
import { CourseSummaryDto } from './course-summary.dto';

@Exclude()
export class EnrollmentResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  courseId: string;

  @Expose()
  @Type(() => CourseSummaryDto)
  @ApiProperty({ type: CourseSummaryDto })
  course: CourseSummaryDto;

  @Expose()
  @ApiProperty()
  enrolledAt: Date;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  completedAt: Date | null;
}
