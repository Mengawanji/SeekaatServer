import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { AppConfigService } from '../../config/app-config.service';
import {
  EVENTS_EXCHANGE,
  TRANSCODE_QUEUE,
  TRANSCODE_RETRY_ROUTING_KEY,
  TRANSCODE_ROUTING_KEY,
} from '../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../queues/producers/event-publisher.service';
import {
  type IAssetRepository,
  ASSET_REPOSITORY,
} from '../../modules/uploads/domain/repositories/asset.repository.interface';
import {
  type IObjectStorageClient,
  OBJECT_STORAGE_CLIENT,
} from '../../modules/uploads/infrastructure/external/s3/object-storage-client.interface';
import { TranscodeJobRequestedEvent } from '../../modules/uploads/domain/events/transcode-job-requested.event';
import { FfmpegTranscodeService } from './ffmpeg-transcode.service';

const HLS_PLAYLIST_CONTENT_TYPE = 'application/vnd.apple.mpegurl';
const HLS_SEGMENT_CONTENT_TYPE = 'video/mp2t';

/**
 * Consumes `TranscodeJobRequestedEvent` — runs only in the worker process
 * (`worker.main.ts` → `WorkerModule`), never the API (coding-standards.md
 * §10). `PENDING → PROCESSING` happens synchronously in
 * `UploadCompletionService`; this handler drives `PROCESSING → READY`
 * (or `FAILED` once bounded retries are exhausted — architecture.md §7).
 */
@Injectable()
export class TranscodeConsumer {
  private readonly logger = new Logger(TranscodeConsumer.name);

  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly assetRepository: IAssetRepository,
    @Inject(OBJECT_STORAGE_CLIENT)
    private readonly objectStorageClient: IObjectStorageClient,
    private readonly ffmpegTranscodeService: FfmpegTranscodeService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: TRANSCODE_ROUTING_KEY,
    queue: TRANSCODE_QUEUE,
  })
  async handleTranscodeRequested(
    payload: TranscodeJobRequestedEvent,
  ): Promise<void> {
    const { assetId } = payload;
    const transcodeJob =
      await this.assetRepository.markTranscodeRunning(assetId);

    try {
      await this.transcode(assetId);
      this.logger.log(`Transcoded asset ${assetId}`);
    } catch (error) {
      await this.handleFailure(assetId, transcodeJob.attempts, error);
    }
  }

  private async transcode(assetId: string): Promise<void> {
    const asset = await this.assetRepository.findById(assetId);
    if (!asset) {
      throw new Error(`Asset ${assetId} not found`);
    }

    const tmpDir = await mkdtemp(join(tmpdir(), 'seekaat-transcode-'));
    try {
      const inputPath = join(tmpDir, 'input');
      await this.objectStorageClient.downloadToFile(
        asset.originalKey,
        inputPath,
      );

      const durationSec =
        await this.ffmpegTranscodeService.probeDurationSec(inputPath);
      const { playlistPath, segmentPaths } =
        await this.ffmpegTranscodeService.transcodeToHls(
          inputPath,
          join(tmpDir, 'output'),
        );

      const processedPrefix = asset.originalKey.replace(/\/original$/, '/hls');
      const playlistKey = `${processedPrefix}/master.m3u8`;
      await this.objectStorageClient.uploadFile(
        playlistKey,
        playlistPath,
        HLS_PLAYLIST_CONTENT_TYPE,
      );
      for (const segmentPath of segmentPaths) {
        const segmentKey = `${processedPrefix}/${basename(segmentPath)}`;
        await this.objectStorageClient.uploadFile(
          segmentKey,
          segmentPath,
          HLS_SEGMENT_CONTENT_TYPE,
        );
      }

      await this.assetRepository.markTranscodeCompleted(
        assetId,
        playlistKey,
        Math.round(durationSec),
      );
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  }

  private async handleFailure(
    assetId: string,
    attempts: number,
    error: unknown,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(
      `Transcode attempt ${attempts} failed for asset ${assetId}: ${message}`,
    );

    const { maxAttempts, retryBaseDelayMs } = this.appConfig.transcode;
    if (attempts >= maxAttempts) {
      await this.assetRepository.markTranscodeFailedTerminal(assetId, message);
      await this.eventPublisher.publishToDeadLetter(
        new TranscodeJobRequestedEvent(assetId),
      );
      return;
    }

    const delayMs = retryBaseDelayMs * 2 ** (attempts - 1);
    await this.eventPublisher.publishWithDelay(
      new TranscodeJobRequestedEvent(assetId),
      delayMs,
      TRANSCODE_RETRY_ROUTING_KEY,
    );
  }
}
