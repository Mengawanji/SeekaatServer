import { plainToInstance } from 'class-transformer';
import { Asset, AssetStatus, Lesson } from '@prisma/client';
import { LessonResponseDto } from '../dto/lesson-response.dto';
import { AssetResponseDto } from '../dto/asset-response.dto';
import { IAssetUrlSigner } from '../../../uploads/infrastructure/external/cloudfront/asset-url-signer.interface';

function toAssetResponseDto(
  asset: Asset,
  signer: IAssetUrlSigner,
): AssetResponseDto {
  const dto = plainToInstance(AssetResponseDto, asset, {
    excludeExtraneousValues: true,
  });
  dto.playbackUrl =
    asset.status === AssetStatus.READY && asset.processedKey
      ? signer.sign(asset.processedKey)
      : null;
  return dto;
}

export function toLessonResponseDto(
  lesson: Lesson & { assets: Asset[] },
  signer: IAssetUrlSigner,
): LessonResponseDto {
  const dto = plainToInstance(LessonResponseDto, lesson, {
    excludeExtraneousValues: true,
  });
  dto.assets = lesson.assets.map((asset) => toAssetResponseDto(asset, signer));
  return dto;
}
