import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  type ILessonLookupRepository,
  LESSON_LOOKUP_REPOSITORY,
} from '../../domain/repositories/lesson-lookup.repository.interface';
import {
  type IAssetRepository,
  ASSET_REPOSITORY,
} from '../../domain/repositories/asset.repository.interface';
import {
  type IObjectStorageClient,
  OBJECT_STORAGE_CLIENT,
} from '../../infrastructure/external/s3/object-storage-client.interface';
import { LessonNotFoundException } from '../../domain/exceptions/lesson-not-found.exception';
import { InvalidUploadContentTypeException } from '../../domain/exceptions/invalid-upload-content-type.exception';
import { UploadTooLargeException } from '../../domain/exceptions/upload-too-large.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import {
  ALLOWED_MIME_TYPES,
  MAX_SIZE_BYTES,
} from '../constants/upload-limits.constant';
import { RequestPresignedUrlDto } from '../dto/request-presigned-url.dto';
import { PresignedUrlResponseDto } from '../dto/presigned-url-response.dto';

/** Matches the `expiresIn` baked into `S3ObjectStorageClient`'s presigned URL. */
const PRESIGNED_PUT_URL_TTL_MS = 15 * 60 * 1000;

@Injectable()
export class PresignedUrlService {
  constructor(
    @Inject(LESSON_LOOKUP_REPOSITORY)
    private readonly lessonLookupRepository: ILessonLookupRepository,
    @Inject(ASSET_REPOSITORY)
    private readonly assetRepository: IAssetRepository,
    @Inject(OBJECT_STORAGE_CLIENT)
    private readonly objectStorageClient: IObjectStorageClient,
  ) {}

  async requestPresignedUrl(
    instructorId: string,
    dto: RequestPresignedUrlDto,
  ): Promise<PresignedUrlResponseDto> {
    const lesson = await this.lessonLookupRepository.findById(dto.lessonId);
    if (!lesson) {
      throw new LessonNotFoundException();
    }
    if (lesson.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }

    const allowedMimeTypes = ALLOWED_MIME_TYPES[dto.type];
    if (!allowedMimeTypes.includes(dto.mimeType)) {
      throw new InvalidUploadContentTypeException(allowedMimeTypes);
    }
    const maxSizeBytes = MAX_SIZE_BYTES[dto.type];
    if (dto.sizeBytes > maxSizeBytes) {
      throw new UploadTooLargeException(maxSizeBytes);
    }

    const assetId = randomUUID();
    const key = `lessons/${dto.lessonId}/assets/${assetId}/original`;

    await this.assetRepository.create({
      id: assetId,
      lessonId: dto.lessonId,
      type: dto.type,
      originalKey: key,
      mimeType: dto.mimeType,
      sizeBytes: dto.sizeBytes,
    });

    const uploadUrl = await this.objectStorageClient.createPresignedPutUrl(
      key,
      dto.mimeType,
    );

    return new PresignedUrlResponseDto(
      assetId,
      uploadUrl,
      key,
      new Date(Date.now() + PRESIGNED_PUT_URL_TTL_MS),
    );
  }
}
