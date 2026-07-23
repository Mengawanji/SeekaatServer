import { Inject, Injectable } from '@nestjs/common';
import { AssetStatus, AssetType } from '@prisma/client';
import {
  type IAssetRepository,
  ASSET_REPOSITORY,
} from '../../domain/repositories/asset.repository.interface';
import {
  type IObjectStorageClient,
  OBJECT_STORAGE_CLIENT,
} from '../../infrastructure/external/s3/object-storage-client.interface';
import { AssetNotFoundException } from '../../domain/exceptions/asset-not-found.exception';
import { UploadAlreadyCompletedException } from '../../domain/exceptions/upload-already-completed.exception';
import { UploadContentMismatchException } from '../../domain/exceptions/upload-content-mismatch.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import { TranscodeJobRequestedEvent } from '../../domain/events/transcode-job-requested.event';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { AssetResponseDto } from '../dto/asset-response.dto';
import { toAssetResponseDto } from '../mappers/asset.mapper';
import {
  MAGIC_BYTES_HEAD_SIZE,
  matchesDeclaredType,
} from '../validation/magic-bytes.validator';

/**
 * `POST /uploads/:assetId/complete` — client confirms the direct-to-S3
 * upload finished. Enqueues a `TranscodeJob` for VIDEO assets; other types
 * have no processing step defined in api-spec.md, so they go straight to
 * `READY`.
 */
@Injectable()
export class UploadCompletionService {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly assetRepository: IAssetRepository,
    @Inject(OBJECT_STORAGE_CLIENT)
    private readonly objectStorageClient: IObjectStorageClient,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async complete(
    assetId: string,
    instructorId: string,
  ): Promise<AssetResponseDto> {
    const asset = await this.assetRepository.findByIdWithOwnership(assetId);
    if (!asset) {
      throw new AssetNotFoundException();
    }
    if (asset.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }
    if (asset.status !== AssetStatus.PENDING) {
      throw new UploadAlreadyCompletedException();
    }

    const head = await this.objectStorageClient.readHeadBytes(
      asset.originalKey,
      MAGIC_BYTES_HEAD_SIZE,
    );
    if (!matchesDeclaredType(head, asset.type)) {
      throw new UploadContentMismatchException();
    }

    if (asset.type === AssetType.VIDEO) {
      const { asset: updated } =
        await this.assetRepository.startTranscode(assetId);
      await this.eventPublisher.publish(
        new TranscodeJobRequestedEvent(assetId),
      );
      return toAssetResponseDto(updated);
    }

    const updated = await this.assetRepository.markReadyDirect(
      assetId,
      asset.originalKey,
    );
    return toAssetResponseDto(updated);
  }
}
