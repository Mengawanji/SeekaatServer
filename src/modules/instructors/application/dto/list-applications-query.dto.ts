import { ApiPropertyOptional } from '@nestjs/swagger';
import { InstructorApprovalStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';

/** `GET /instructors/applications [offset]` — filterable by status (api-spec.md). */
export class ListApplicationsQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional({ enum: InstructorApprovalStatus })
  @IsOptional()
  @IsEnum(InstructorApprovalStatus)
  status?: InstructorApprovalStatus;
}
