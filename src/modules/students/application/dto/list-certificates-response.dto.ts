import { OffsetPaginatedResponseDto } from '../../../../common/base-classes/paginated-response.dto';
import { CertificateResponseDto } from './certificate-response.dto';

/**
 * `GET /students/me/certificates` (api-spec.md doesn't tag a pagination
 * style for this endpoint — offset is used here to match its sibling
 * `/students/me/enrollments [offset]`, and because coding-standards.md §3
 * requires every list endpoint to be bounded regardless. Noted in
 * api-spec.md's `students` table in the same change.
 */
export class ListCertificatesResponseDto extends OffsetPaginatedResponseDto(
  CertificateResponseDto,
) {}
