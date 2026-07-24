import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

/** `GET /admin/reports/overview` response (api-spec.md). */
@Exclude()
export class AdminReportsOverviewResponseDto {
  @Expose()
  @ApiProperty()
  totalUsers: number;

  @Expose()
  @ApiProperty()
  activeCourses: number;

  @Expose()
  @ApiProperty({ description: 'USD cents, COMPLETED purchases only' })
  revenueCents: number;

  @Expose()
  @ApiProperty()
  openEscalations: number;
}
