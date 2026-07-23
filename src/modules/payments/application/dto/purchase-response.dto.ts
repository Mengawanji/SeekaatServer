import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { PurchaseStatus } from '@prisma/client';

@Exclude()
export class PurchaseResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  courseId: string;

  @Expose()
  @ApiProperty()
  amountCents: number;

  @Expose()
  @ApiProperty()
  currency: string;

  @Expose()
  @ApiProperty({ enum: PurchaseStatus })
  status: PurchaseStatus;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}
