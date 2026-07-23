import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { CourseLevel, CourseStatus } from '@prisma/client';

@Exclude()
export class CourseResponseDto {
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
  subtitle: string | null;

  @Expose()
  @ApiProperty()
  description: string;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  thumbnailUrl: string | null;

  @Expose()
  @ApiProperty()
  priceCents: number;

  @Expose()
  @ApiProperty({ enum: CourseLevel })
  level: CourseLevel;

  @Expose()
  @ApiProperty({ enum: CourseStatus })
  status: CourseStatus;

  @Expose()
  @ApiProperty()
  categoryId: string;

  @Expose()
  @ApiProperty()
  instructorId: string;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  submittedAt: Date | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  reviewedAt: Date | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  reviewedByAdminId: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  rejectionReason: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  publishedAt: Date | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  archivedAt: Date | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;

  @Expose()
  @ApiProperty()
  updatedAt: Date;
}
