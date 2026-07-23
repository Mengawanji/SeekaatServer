import { AssetStatus, AssetType, TranscodeJobStatus } from '@prisma/client';
import { UploadStatusService } from '../application/services/upload-status.service';
import { IAssetRepository } from '../domain/repositories/asset.repository.interface';
import { AssetNotFoundException } from '../domain/exceptions/asset-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('UploadStatusService', () => {
  let service: UploadStatusService;
  let assetRepository: jest.Mocked<IAssetRepository>;

  const baseAsset = {
    id: 'asset-1',
    lessonId: 'lesson-1',
    type: AssetType.VIDEO,
    status: AssetStatus.PROCESSING,
    originalKey: 'lessons/lesson-1/assets/asset-1/original',
    processedKey: null,
    transcriptText: null,
    mimeType: 'video/mp4',
    sizeBytes: 1000,
    createdAt: new Date(),
    updatedAt: new Date(),
    instructorId: 'instructor-1',
  };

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
    service = new UploadStatusService(assetRepository);
  });

  it('throws AssetNotFoundException when the asset does not exist', async () => {
    assetRepository.findByIdWithTranscodeJob.mockResolvedValue(null);

    await expect(service.getStatus('asset-1', 'instructor-1')).rejects.toThrow(
      AssetNotFoundException,
    );
  });

  it('throws OwnershipViolationException for a non-owning instructor', async () => {
    assetRepository.findByIdWithTranscodeJob.mockResolvedValue({
      ...baseAsset,
      transcodeJob: null,
    });

    await expect(service.getStatus('asset-1', 'someone-else')).rejects.toThrow(
      OwnershipViolationException,
    );
  });

  it('returns asset + transcodeJob status for the owning instructor', async () => {
    assetRepository.findByIdWithTranscodeJob.mockResolvedValue({
      ...baseAsset,
      transcodeJob: {
        id: 'job-1',
        assetId: 'asset-1',
        status: TranscodeJobStatus.RUNNING,
        attempts: 1,
        errorMessage: null,
        startedAt: new Date(),
        completedAt: null,
        createdAt: new Date(),
      },
    });

    const result = await service.getStatus('asset-1', 'instructor-1');

    expect(result.assetId).toBe('asset-1');
    expect(result.assetStatus).toBe(AssetStatus.PROCESSING);
    expect(result.transcodeJob?.status).toBe(TranscodeJobStatus.RUNNING);
    expect(result.transcodeJob?.attempts).toBe(1);
  });

  it('returns a null transcodeJob for a non-video asset', async () => {
    assetRepository.findByIdWithTranscodeJob.mockResolvedValue({
      ...baseAsset,
      type: AssetType.PDF,
      status: AssetStatus.READY,
      transcodeJob: null,
    });

    const result = await service.getStatus('asset-1', 'instructor-1');
    expect(result.transcodeJob).toBeNull();
  });
});
