import { plainToInstance } from 'class-transformer';
import { Asset, TranscodeJob } from '@prisma/client';
import { AssetResponseDto } from '../dto/asset-response.dto';
import { UploadStatusResponseDto } from '../dto/upload-status-response.dto';

export function toAssetResponseDto(asset: Asset): AssetResponseDto {
  return plainToInstance(AssetResponseDto, asset, {
    excludeExtraneousValues: true,
  });
}

export function toUploadStatusResponseDto(
  asset: Asset,
  transcodeJob: TranscodeJob | null,
): UploadStatusResponseDto {
  return plainToInstance(
    UploadStatusResponseDto,
    {
      assetId: asset.id,
      assetStatus: asset.status,
      transcodeJob,
    },
    { excludeExtraneousValues: true },
  );
}
