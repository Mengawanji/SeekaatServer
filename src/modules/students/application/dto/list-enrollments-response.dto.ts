import { OffsetPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { EnrollmentResponseDto } from './enrollment-response.dto';

/** `GET /students/me/enrollments [offset]` (api-spec.md). */
export class ListEnrollmentsResponseDto extends OffsetPaginatedResponseDto(
  EnrollmentResponseDto,
) {}
