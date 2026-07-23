import { OffsetPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { UserResponseDto } from './user-response.dto';

export class ListUsersResponseDto extends OffsetPaginatedResponseDto(
  UserResponseDto,
) {}
