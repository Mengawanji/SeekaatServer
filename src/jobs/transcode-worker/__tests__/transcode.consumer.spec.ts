import { TranscodeConsumer } from '../transcode.consumer';
import { IAssetRepository } from '../../../modules/uploads/domain/repositories/asset.repository.interface';
import { IObjectStorageClient } from '../../../modules/uploads/infrastructure/external/s3/object-storage-client.interface';
import { FfmpegTranscodeService } from '../ffmpeg-transcode.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import { TranscodeJobRequestedEvent } from '../../../modules/uploads/domain/events/transcode-job-requested.event';
import { TRANSCODE_RETRY_ROUTING_KEY } from '../../../queues/config/rabbitmq.constants';

describe('TranscodeConsumer', () => {
  let consumer: TranscodeConsumer;
  let assetRepository: jest.Mocked<IAssetRepository>;
  let objectStorageClient: jest.Mocked<IObjectStorageClient>;
  let ffmpegTranscodeService: jest.Mocked<FfmpegTranscodeService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const asset = {
    id: 'asset-1',
    lessonId: 'lesson-1',
    type: 'VIDEO',
    status: 'PROCESSING',
    originalKey: 'lessons/lesson-1/assets/asset-1/original',
    processedKey: null,
    transcriptText: null,
    mimeType: 'video/mp4',
    sizeBytes: 1000,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    assetRepository = {
      create: jest.fn(),
      findById: jest.fn().mockResolvedValue(asset),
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
      downloadToFile: jest.fn().mockResolvedValue(undefined),
      uploadFile: jest.fn().mockResolvedValue(undefined),
    };
    ffmpegTranscodeService = {
      probeDurationSec: jest.fn(),
      transcodeToHls: jest.fn(),
    } as unknown as jest.Mocked<FfmpegTranscodeService>;
    eventPublisher = {
      publish: jest.fn(),
      publishWithDelay: jest.fn(),
      publishToDeadLetter: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;
    appConfig = {
      transcode: { maxAttempts: 3, retryBaseDelayMs: 2000 },
    } as unknown as AppConfigService;

    consumer = new TranscodeConsumer(
      assetRepository,
      objectStorageClient,
      ffmpegTranscodeService,
      eventPublisher,
      appConfig,
    );
  });

  it('transcodes successfully: downloads, probes, transcodes, uploads all outputs, marks completed', async () => {
    assetRepository.markTranscodeRunning.mockResolvedValue({
      id: 'job-1',
      assetId: 'asset-1',
      status: 'RUNNING',
      attempts: 1,
      errorMessage: null,
      startedAt: new Date(),
      completedAt: null,
      createdAt: new Date(),
    } as never);
    ffmpegTranscodeService.probeDurationSec.mockResolvedValue(12.6);
    ffmpegTranscodeService.transcodeToHls.mockResolvedValue({
      playlistPath: '/tmp/x/master.m3u8',
      segmentPaths: ['/tmp/x/seg0.ts', '/tmp/x/seg1.ts'],
    });

    await consumer.handleTranscodeRequested(
      new TranscodeJobRequestedEvent('asset-1'),
    );

    expect(objectStorageClient.downloadToFile).toHaveBeenCalledWith(
      asset.originalKey,
      expect.any(String),
    );
    expect(objectStorageClient.uploadFile).toHaveBeenCalledTimes(3); // playlist + 2 segments
    expect(assetRepository.markTranscodeCompleted).toHaveBeenCalledWith(
      'asset-1',
      'lessons/lesson-1/assets/asset-1/hls/master.m3u8',
      13, // rounded
    );
    expect(assetRepository.markTranscodeFailedTerminal).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
  });

  it('schedules a bounded-backoff retry when attempts remain', async () => {
    assetRepository.markTranscodeRunning.mockResolvedValue({
      id: 'job-1',
      assetId: 'asset-1',
      status: 'RUNNING',
      attempts: 2,
      errorMessage: null,
      startedAt: new Date(),
      completedAt: null,
      createdAt: new Date(),
    } as never);
    objectStorageClient.downloadToFile.mockRejectedValue(
      new Error('S3 object not found'),
    );

    await consumer.handleTranscodeRequested(
      new TranscodeJobRequestedEvent('asset-1'),
    );

    expect(assetRepository.markTranscodeFailedTerminal).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    // attempts=2 < maxAttempts=3 -> delay = 2000 * 2^(2-1) = 4000
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      new TranscodeJobRequestedEvent('asset-1'),
      4000,
      TRANSCODE_RETRY_ROUTING_KEY,
    );
  });

  it('marks the job permanently FAILED and routes to the DLQ once attempts are exhausted', async () => {
    assetRepository.markTranscodeRunning.mockResolvedValue({
      id: 'job-1',
      assetId: 'asset-1',
      status: 'RUNNING',
      attempts: 3, // == maxAttempts
      errorMessage: null,
      startedAt: new Date(),
      completedAt: null,
      createdAt: new Date(),
    } as never);
    objectStorageClient.downloadToFile.mockRejectedValue(
      new Error('S3 object not found'),
    );

    await consumer.handleTranscodeRequested(
      new TranscodeJobRequestedEvent('asset-1'),
    );

    expect(assetRepository.markTranscodeFailedTerminal).toHaveBeenCalledWith(
      'asset-1',
      'S3 object not found',
    );
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalledWith(
      new TranscodeJobRequestedEvent('asset-1'),
    );
    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
  });
});
