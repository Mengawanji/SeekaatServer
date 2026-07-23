import { CursorPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { BookmarkResponseDto } from './bookmark-response.dto';

/** `GET /enrollments/:id/bookmarks [cursor]` (api-spec.md). */
export class ListBookmarksResponseDto extends CursorPaginatedResponseDto(
  BookmarkResponseDto,
) {}
