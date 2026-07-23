import { OffsetPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { PurchaseResponseDto } from './purchase-response.dto';

/** `GET /payments/me/purchases [offset]` (api-spec.md). */
export class ListPurchasesResponseDto extends OffsetPaginatedResponseDto(
  PurchaseResponseDto,
) {}
