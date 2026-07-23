import { CursorPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { NoteResponseDto } from './note-response.dto';

/** `GET /enrollments/:id/notes [cursor]` (api-spec.md). */
export class ListNotesResponseDto extends CursorPaginatedResponseDto(
  NoteResponseDto,
) {}
