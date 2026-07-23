import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { UploadsController } from './presentation/controllers/uploads.controller';
import { PresignedUrlService } from './application/services/presigned-url.service';
import { UploadCompletionService } from './application/services/upload-completion.service';
import { UploadStatusService } from './application/services/upload-status.service';
import { LESSON_LOOKUP_REPOSITORY } from './domain/repositories/lesson-lookup.repository.interface';
import { LessonLookupRepository } from './infrastructure/persistence/lesson-lookup.repository';
import { ASSET_REPOSITORY } from './domain/repositories/asset.repository.interface';
import { AssetRepository } from './infrastructure/persistence/asset.repository';
import { OBJECT_STORAGE_CLIENT } from './infrastructure/external/s3/object-storage-client.interface';
import { S3ObjectStorageClient } from './infrastructure/external/s3/s3-object-storage-client.service';
import { ASSET_URL_SIGNER } from './infrastructure/external/cloudfront/asset-url-signer.interface';
import { CloudFrontAssetUrlSigner } from './infrastructure/external/cloudfront/cloudfront-asset-url-signer.service';

/**
 * dependency-graph.md: "uploads ────► (no module deps — standalone, exports
 * AssetService)". `ASSET_REPOSITORY` and `OBJECT_STORAGE_CLIENT` are
 * exported for `jobs/transcode-worker` (the FFmpeg consumer, which runs in
 * the separate worker process, not here); `ASSET_URL_SIGNER` is exported
 * for `lessons`' `GET /lessons/:id`.
 */
@Module({
  imports: [QueuesModule],
  controllers: [UploadsController],
  providers: [
    PresignedUrlService,
    UploadCompletionService,
    UploadStatusService,
    { provide: LESSON_LOOKUP_REPOSITORY, useClass: LessonLookupRepository },
    { provide: ASSET_REPOSITORY, useClass: AssetRepository },
    { provide: OBJECT_STORAGE_CLIENT, useClass: S3ObjectStorageClient },
    { provide: ASSET_URL_SIGNER, useClass: CloudFrontAssetUrlSigner },
  ],
  exports: [ASSET_URL_SIGNER, ASSET_REPOSITORY, OBJECT_STORAGE_CLIENT],
})
export class UploadsModule {}
