import { OffsetPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { InstructorApplicationResponseDto } from './instructor-application-response.dto';

export class ListApplicationsResponseDto extends OffsetPaginatedResponseDto(
  InstructorApplicationResponseDto,
) {}
