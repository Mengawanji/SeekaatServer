import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { UploadsModule } from '../../modules/uploads/uploads.module';
import { FfmpegTranscodeService } from './ffmpeg-transcode.service';
import { TranscodeConsumer } from './transcode.consumer';

/**
 * Imported only by `WorkerModule` (worker.main.ts) — never by `AppModule` —
 * so the `@RabbitSubscribe` consumer registered here only ever runs in the
 * separate worker process (coding-standards.md §10).
 */
@Module({
  imports: [QueuesModule, UploadsModule],
  providers: [FfmpegTranscodeService, TranscodeConsumer],
})
export class TranscodeWorkerModule {}
