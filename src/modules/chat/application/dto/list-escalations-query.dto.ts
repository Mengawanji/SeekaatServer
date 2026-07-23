import { ApiPropertyOptional } from '@nestjs/swagger';
import { EscalationStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';

/** `GET /instructors/me/escalations [offset]` — filter: status (api-spec.md). */
export class ListEscalationsQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional({ enum: EscalationStatus })
  @IsOptional()
  @IsEnum(EscalationStatus)
  status?: EscalationStatus;
}
