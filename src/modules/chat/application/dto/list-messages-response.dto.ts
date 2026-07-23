import { CursorPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { MessageResponseDto } from './message-response.dto';

/** `GET /conversations/:id/messages [cursor]` (api-spec.md). */
export class ListMessagesResponseDto extends CursorPaginatedResponseDto(
  MessageResponseDto,
) {}
