import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

/** Nested course summary reused by `EnrollmentResponseDto` and `CertificateResponseDto`. */
@Exclude()
export class CourseSummaryDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  title: string;

  @Expose()
  @ApiProperty()
  slug: string;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  thumbnailUrl: string | null;
}
