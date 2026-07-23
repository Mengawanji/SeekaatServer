import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { AssetStatus, AssetType } from '@prisma/client';

@Exclude()
export class AssetResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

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
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Short-expiry signed CloudFront URL; null until the asset finishes processing',
  })
  playbackUrl: string | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}
