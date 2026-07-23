import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

/** One `Progress` row, nested inside `EnrollmentProgressResponseDto.lessons`. */
@Exclude()
export class LessonProgressDto {
  @Expose()
  @ApiProperty()
  lessonId: string;

  @Expose()
  @ApiProperty()
  isCompleted: boolean;

  @Expose()
  @ApiProperty({ nullable: true, type: Number })
  lastPositionSec: number | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  completedAt: Date | null;

  @Expose()
  @ApiProperty()
  updatedAt: Date;
}
