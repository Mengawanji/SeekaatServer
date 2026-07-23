import { AssetType } from '@prisma/client';
import { PresignedUrlService } from '../application/services/presigned-url.service';
import { ILessonLookupRepository } from '../domain/repositories/lesson-lookup.repository.interface';
import { IAssetRepository } from '../domain/repositories/asset.repository.interface';
import { IObjectStorageClient } from '../infrastructure/external/s3/object-storage-client.interface';
import { LessonNotFoundException } from '../domain/exceptions/lesson-not-found.exception';
import { InvalidUploadContentTypeException } from '../domain/exceptions/invalid-upload-content-type.exception';
import { UploadTooLargeException } from '../domain/exceptions/upload-too-large.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('PresignedUrlService', () => {
  let service: PresignedUrlService;
  let lessonLookupRepository: jest.Mocked<ILessonLookupRepository>;
  let assetRepository: jest.Mocked<IAssetRepository>;
  let objectStorageClient: jest.Mocked<IObjectStorageClient>;

  beforeEach(() => {
    lessonLookupRepository = { findById: jest.fn() };
    assetRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByIdWithOwnership: jest.fn(),
      findByIdWithTranscodeJob: jest.fn(),
      startTranscode: jest.fn(),
      markReadyDirect: jest.fn(),
      markTranscodeRunning: jest.fn(),
      markTranscodeCompleted: jest.fn(),
      markTranscodeFailedTerminal: jest.fn(),
    };
    objectStorageClient = {
      createPresignedPutUrl: jest.fn(),
      downloadToFile: jest.fn(),
      uploadFile: jest.fn(),
    };
    service = new PresignedUrlService(
      lessonLookupRepository,
      assetRepository,
      objectStorageClient,
    );
  });

  it('throws LessonNotFoundException when the lesson does not exist', async () => {
    lessonLookupRepository.findById.mockResolvedValue(null);

    await expect(
      service.requestPresignedUrl('instructor-1', {
        lessonId: 'lesson-1',
        type: AssetType.VIDEO,
        mimeType: 'video/mp4',
        sizeBytes: 1000,
      }),
    ).rejects.toThrow(LessonNotFoundException);
  });

  it('throws OwnershipViolationException for a non-owning instructor', async () => {
    lessonLookupRepository.findById.mockResolvedValue({
      id: 'lesson-1',
      instructorId: 'someone-else',
    });

    await expect(
      service.requestPresignedUrl('instructor-1', {
        lessonId: 'lesson-1',
        type: AssetType.VIDEO,
        mimeType: 'video/mp4',
        sizeBytes: 1000,
      }),
    ).rejects.toThrow(OwnershipViolationException);
  });

  it('throws InvalidUploadContentTypeException for a disallowed mimeType', async () => {
    lessonLookupRepository.findById.mockResolvedValue({
      id: 'lesson-1',
      instructorId: 'instructor-1',
    });

    await expect(
      service.requestPresignedUrl('instructor-1', {
        lessonId: 'lesson-1',
        type: AssetType.VIDEO,
        mimeType: 'application/zip',
        sizeBytes: 1000,
      }),
    ).rejects.toThrow(InvalidUploadContentTypeException);
    expect(assetRepository.create).not.toHaveBeenCalled();
  });

  it('throws UploadTooLargeException when sizeBytes exceeds the type limit', async () => {
    lessonLookupRepository.findById.mockResolvedValue({
      id: 'lesson-1',
      instructorId: 'instructor-1',
    });

    await expect(
      service.requestPresignedUrl('instructor-1', {
        lessonId: 'lesson-1',
        type: AssetType.PDF,
        mimeType: 'application/pdf',
        sizeBytes: 100 * 1024 * 1024, // 100MB > 50MB PDF limit
      }),
    ).rejects.toThrow(UploadTooLargeException);
    expect(assetRepository.create).not.toHaveBeenCalled();
  });

  it('creates the asset and returns a presigned URL when valid and owned', async () => {
    lessonLookupRepository.findById.mockResolvedValue({
      id: 'lesson-1',
      instructorId: 'instructor-1',
    });
    assetRepository.create.mockResolvedValue({
      id: 'asset-1',
      lessonId: 'lesson-1',
      type: AssetType.VIDEO,
      status: 'PENDING',
      originalKey: 'lessons/lesson-1/assets/asset-1/original',
      processedKey: null,
      transcriptText: null,
      mimeType: 'video/mp4',
      sizeBytes: 1000,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);
    objectStorageClient.createPresignedPutUrl.mockResolvedValue(
      'https://s3.example/presigned',
    );

    const result = await service.requestPresignedUrl('instructor-1', {
      lessonId: 'lesson-1',
      type: AssetType.VIDEO,
      mimeType: 'video/mp4',
      sizeBytes: 1000,
    });

    expect(assetRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        lessonId: 'lesson-1',
        type: AssetType.VIDEO,
        mimeType: 'video/mp4',
        sizeBytes: 1000,
      }),
    );
    expect(objectStorageClient.createPresignedPutUrl).toHaveBeenCalledWith(
      expect.stringContaining('lessons/lesson-1/assets/'),
      'video/mp4',
    );
    expect(result.uploadUrl).toBe('https://s3.example/presigned');
    expect(result.assetId).toBeTruthy();
  });
});
