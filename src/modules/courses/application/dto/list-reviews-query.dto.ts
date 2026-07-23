import { CursorPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';

/** `GET /courses/:id/reviews [cursor]` (api-spec.md). */
export class ListReviewsQueryDto extends CursorPaginationQueryDto {}
