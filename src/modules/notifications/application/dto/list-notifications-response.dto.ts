import { CursorPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { NotificationResponseDto } from './notification-response.dto';

/** `GET /notifications [cursor]` (api-spec.md). */
export class ListNotificationsResponseDto extends CursorPaginatedResponseDto(
  NotificationResponseDto,
) {}
