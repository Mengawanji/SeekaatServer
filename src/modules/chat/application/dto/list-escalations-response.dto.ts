import { OffsetPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { EscalationResponseDto } from './escalation-response.dto';

/** `GET /instructors/me/escalations [offset]` (api-spec.md). */
export class ListEscalationsResponseDto extends OffsetPaginatedResponseDto(
  EscalationResponseDto,
) {}
