import { ApiPropertyOptional } from '@nestjs/swagger';
import { RefundStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';

/** `GET /payments/refund-requests [offset]` — filter: status (api-spec.md). */
export class ListRefundRequestsQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional({ enum: RefundStatus })
  @IsOptional()
  @IsEnum(RefundStatus)
  status?: RefundStatus;
}
