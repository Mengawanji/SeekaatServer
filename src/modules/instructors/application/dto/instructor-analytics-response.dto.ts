import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

/** `GET /instructors/me/analytics` response (api-spec.md). */
@Exclude()
export class InstructorAnalyticsResponseDto {
  @Expose()
  @ApiProperty()
  totalCourses: number;

  @Expose()
  @ApiProperty()
  totalEnrollments: number;

  @Expose()
  @ApiProperty()
  completedEnrollments: number;

  @Expose()
  @ApiProperty({ description: 'Percentage, 0-100, rounded to 2dp' })
  completionRate: number;

  @Expose()
  @ApiProperty({ description: 'USD cents, COMPLETED purchases only' })
  revenueCents: number;

  @Expose()
  @ApiProperty()
  totalEscalations: number;

  @Expose()
  @ApiProperty()
  openEscalations: number;
}
