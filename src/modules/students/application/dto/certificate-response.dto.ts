import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';
import { CourseSummaryDto } from './course-summary.dto';

/** `GET /students/me/certificates` item (api-spec.md). */
@Exclude()
export class CertificateResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @Type(() => CourseSummaryDto)
  @ApiProperty({ type: CourseSummaryDto })
  course: CourseSummaryDto;

  @Expose()
  @ApiProperty()
  verificationCode: string;

  @Expose()
  @ApiProperty()
  pdfUrl: string;

  @Expose()
  @ApiProperty()
  issuedAt: Date;
}
