import { ApiProperty } from '@nestjs/swagger';

/** `GET /certificates/verify/:code` response (api-spec.md; 🌐 public, no auth). */
export class CertificateVerificationResponseDto {
  @ApiProperty()
  verificationCode: string;

  @ApiProperty()
  studentName: string;

  @ApiProperty()
  courseTitle: string;

  @ApiProperty()
  pdfUrl: string;

  @ApiProperty()
  issuedAt: Date;

  constructor(
    verificationCode: string,
    studentName: string,
    courseTitle: string,
    pdfUrl: string,
    issuedAt: Date,
  ) {
    this.verificationCode = verificationCode;
    this.studentName = studentName;
    this.courseTitle = courseTitle;
    this.pdfUrl = pdfUrl;
    this.issuedAt = issuedAt;
  }
}
