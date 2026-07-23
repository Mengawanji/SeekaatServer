import { CursorPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';

/** `GET /conversations/:id/messages [cursor]` (api-spec.md). */
export class ListMessagesQueryDto extends CursorPaginationQueryDto {}
