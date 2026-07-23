import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { InstructorApprovalStatus } from '@prisma/client';

@Exclude()
export class InstructorApplicationResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  userId: string;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  bio: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  headline: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  credentialDocUrl: string | null;

  @Expose()
  @ApiProperty({ enum: InstructorApprovalStatus })
  status: InstructorApprovalStatus;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  reviewedByAdminId: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  reviewedAt: Date | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  rejectionReason: string | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;

  @Expose()
  @ApiProperty()
  updatedAt: Date;

  /** Only present on admin review-queue listings, where the applicant is joined in. */
  @Expose()
  @ApiProperty({ required: false })
  applicantEmail?: string;

  @Expose()
  @ApiProperty({ required: false })
  applicantFirstName?: string;

  @Expose()
  @ApiProperty({ required: false })
  applicantLastName?: string;
}
