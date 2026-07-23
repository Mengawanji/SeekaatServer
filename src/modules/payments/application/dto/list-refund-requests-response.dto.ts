import { OffsetPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { RefundResponseDto } from './refund-response.dto';

/** `GET /payments/refund-requests [offset]` (api-spec.md). */
export class ListRefundRequestsResponseDto extends OffsetPaginatedResponseDto(
  RefundResponseDto,
) {}
