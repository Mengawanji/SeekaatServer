import { CursorPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { ReviewResponseDto } from './review-response.dto';

export class ListReviewsResponseDto extends CursorPaginatedResponseDto(
  ReviewResponseDto,
) {}
