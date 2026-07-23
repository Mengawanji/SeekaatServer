import { AssetStatus, AssetType } from '@prisma/client';
import { UploadCompletionService } from '../application/services/upload-completion.service';
import { IAssetRepository } from '../domain/repositories/asset.repository.interface';
import { IObjectStorageClient } from '../infrastructure/external/s3/object-storage-client.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { TranscodeJobRequestedEvent } from '../domain/events/transcode-job-requested.event';
import { AssetNotFoundException } from '../domain/exceptions/asset-not-found.exception';
import { UploadAlreadyCompletedException } from '../domain/exceptions/upload-already-completed.exception';
import { UploadContentMismatchException } from '../domain/exceptions/upload-content-mismatch.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('UploadCompletionService', () => {
  let service: UploadCompletionService;
  let assetRepository: jest.Mocked<IAssetRepository>;
  let objectStorageClient: jest.Mocked<IObjectStorageClient>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const baseAsset = {
    id: 'asset-1',
    lessonId: 'lesson-1',
    status: AssetStatus.PENDING,
    originalKey: 'lessons/lesson-1/assets/asset-1/original',
    processedKey: null,
    transcriptText: null,
    mimeType: 'video/mp4',
    sizeBytes: 1000,
    createdAt: new Date(),
    updatedAt: new Date(),
    instructorId: 'instructor-1',
  };

  const validMp4Head = Buffer.from([
    0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
  ]); // size + 'ftyp' + 'isom'

  beforeEach(() => {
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
      readHeadBytes: jest.fn().mockResolvedValue(validMp4Head),
    };
    eventPublisher = {
      publish: jest.fn(),
      publishWithDelay: jest.fn(),
      publishToDeadLetter: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;
    service = new UploadCompletionService(
      assetRepository,
      objectStorageClient,
      eventPublisher,
    );
  });

  it('throws AssetNotFoundException when the asset does not exist', async () => {
    assetRepository.findByIdWithOwnership.mockResolvedValue(null);

    await expect(service.complete('asset-1', 'instructor-1')).rejects.toThrow(
      AssetNotFoundException,
    );
  });

  it('throws OwnershipViolationException for a non-owning instructor', async () => {
    assetRepository.findByIdWithOwnership.mockResolvedValue({
      ...baseAsset,
      type: AssetType.VIDEO,
    });

    await expect(service.complete('asset-1', 'someone-else')).rejects.toThrow(
      OwnershipViolationException,
    );
  });

  it('throws UploadContentMismatchException when the uploaded bytes do not match the declared type', async () => {
    assetRepository.findByIdWithOwnership.mockResolvedValue({
      ...baseAsset,
      type: AssetType.VIDEO,
    });
    objectStorageClient.readHeadBytes.mockResolvedValue(
      Buffer.from('this is not a video file'),
    );

    await expect(service.complete('asset-1', 'instructor-1')).rejects.toThrow(
      UploadContentMismatchException,
    );
    expect(assetRepository.startTranscode).not.toHaveBeenCalled();
  });

  it('throws UploadAlreadyCompletedException when the asset is not PENDING', async () => {
    assetRepository.findByIdWithOwnership.mockResolvedValue({
      ...baseAsset,
      type: AssetType.VIDEO,
      status: AssetStatus.READY,
    });

    await expect(service.complete('asset-1', 'instructor-1')).rejects.toThrow(
      UploadAlreadyCompletedException,
    );
  });

  it('starts a transcode job and publishes exactly one event for VIDEO assets', async () => {
    assetRepository.findByIdWithOwnership.mockResolvedValue({
      ...baseAsset,
      type: AssetType.VIDEO,
    });
    assetRepository.startTranscode.mockResolvedValue({
      asset: {
        ...baseAsset,
        type: AssetType.VIDEO,
        status: AssetStatus.PROCESSING,
      },
      transcodeJob: {
        id: 'job-1',
        assetId: 'asset-1',
        status: 'QUEUED',
        attempts: 0,
        errorMessage: null,
        startedAt: null,
        completedAt: null,
        createdAt: new Date(),
      } as never,
    });

    const result = await service.complete('asset-1', 'instructor-1');

    expect(assetRepository.startTranscode).toHaveBeenCalledWith('asset-1');
    expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(eventPublisher.publish).toHaveBeenCalledWith(
      new TranscodeJobRequestedEvent('asset-1'),
    );
    expect(assetRepository.markReadyDirect).not.toHaveBeenCalled();
    expect(result.status).toBe(AssetStatus.PROCESSING);
  });

  it('marks non-video assets READY directly, with no TranscodeJob or event', async () => {
    assetRepository.findByIdWithOwnership.mockResolvedValue({
      ...baseAsset,
      type: AssetType.PDF,
      mimeType: 'application/pdf',
    });
    objectStorageClient.readHeadBytes.mockResolvedValue(
      Buffer.from('%PDF-1.4'),
    );
    assetRepository.markReadyDirect.mockResolvedValue({
      ...baseAsset,
      type: AssetType.PDF,
      status: AssetStatus.READY,
      processedKey: baseAsset.originalKey,
    });

    const result = await service.complete('asset-1', 'instructor-1');

    expect(assetRepository.markReadyDirect).toHaveBeenCalledWith(
      'asset-1',
      baseAsset.originalKey,
    );
    expect(assetRepository.startTranscode).not.toHaveBeenCalled();
    expect(eventPublisher.publish).not.toHaveBeenCalled();
    expect(result.status).toBe(AssetStatus.READY);
  });
});
