import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { EscalationStatus } from '@prisma/client';

@Exclude()
export class EscalationResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  messageId: string;

  @Expose()
  @ApiProperty()
  courseId: string;

  @Expose()
  @ApiProperty({ enum: EscalationStatus })
  status: EscalationStatus;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  instructorAnswer: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  answeredAt: Date | null;

  @Expose()
  @ApiProperty()
  expiresAt: Date;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}
