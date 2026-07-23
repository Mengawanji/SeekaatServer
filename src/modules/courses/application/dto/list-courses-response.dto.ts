import { OffsetPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { CourseResponseDto } from './course-response.dto';

export class ListCoursesResponseDto extends OffsetPaginatedResponseDto(
  CourseResponseDto,
) {}
