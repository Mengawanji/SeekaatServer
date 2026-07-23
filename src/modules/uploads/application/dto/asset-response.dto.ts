import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { AssetStatus, AssetType } from '@prisma/client';

@Exclude()
export class AssetResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  lessonId: string;

  @Expose()
  @ApiProperty({ enum: AssetType })
  type: AssetType;

  @Expose()
  @ApiProperty({ enum: AssetStatus })
  status: AssetStatus;

  @Expose()
  @ApiProperty()
  mimeType: string;

  @Expose()
  @ApiProperty()
  sizeBytes: number;

  @Expose()
  @ApiProperty()
  createdAt: Date;

  @Expose()
  @ApiProperty()
  updatedAt: Date;
}
