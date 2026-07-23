import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { RefundStatus } from '@prisma/client';

@Exclude()
export class RefundResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  purchaseId: string;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  reason: string | null;

  @Expose()
  @ApiProperty({ enum: RefundStatus })
  status: RefundStatus;

  @Expose()
  @ApiProperty()
  requestedAt: Date;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  processedAt: Date | null;
}
