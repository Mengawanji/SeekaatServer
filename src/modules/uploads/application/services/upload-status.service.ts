import { Inject, Injectable } from '@nestjs/common';
import {
  type IAssetRepository,
  ASSET_REPOSITORY,
} from '../../domain/repositories/asset.repository.interface';
import { AssetNotFoundException } from '../../domain/exceptions/asset-not-found.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import { UploadStatusResponseDto } from '../dto/upload-status-response.dto';
import { toUploadStatusResponseDto } from '../mappers/asset.mapper';

/** `GET /uploads/:assetId/status` — polls `Asset.status` / `TranscodeJob.status` (api-spec.md). */
@Injectable()
export class UploadStatusService {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly assetRepository: IAssetRepository,
  ) {}

  async getStatus(
    assetId: string,
    instructorId: string,
  ): Promise<UploadStatusResponseDto> {
    const asset = await this.assetRepository.findByIdWithTranscodeJob(assetId);
    if (!asset) {
      throw new AssetNotFoundException();
    }
    if (asset.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }

    return toUploadStatusResponseDto(asset, asset.transcodeJob);
  }
}
