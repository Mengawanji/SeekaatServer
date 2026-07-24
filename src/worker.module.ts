import { Module } from '@nestjs/common';
import { WinstonModule } from 'nest-winston';
import { AppConfigModule } from './config/app-config.module';
import { AppConfigService } from './config/app-config.service';
import { buildWinstonOptions } from './config/winston.config';
import { PrismaModule } from './database/prisma/prisma.module';
import { RedisModule } from './database/redis/redis.module';
import { QueuesModule } from './queues/queues.module';
import { TranscodeWorkerModule } from './jobs/transcode-worker/transcode-worker.module';
import { EmbeddingWorkerModule } from './jobs/embedding-worker/embedding-worker.module';

/**
 * Composition root for the separate worker process (coding-standards.md
 * §10) — cross-cutting infra plus every `jobs/*` consumer module, deliberately
 * excluding anything HTTP-only (controllers, guards, throttler, health
 * endpoints). No module here should ever be imported back into
 * `app.module.ts`'s (the API's) module tree, or its RabbitMQ consumers would
 * run redundantly in both processes.
 */
@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    // `@Global()`, so this alone makes `REDIS_CLIENT` resolvable anywhere in
    // this process's module tree — needed because `EmbeddingWorkerModule`
    // imports `AiModule` in full (`jobs/embedding-worker/embedding-worker.module.ts`'s
    // doc comment), which also carries `RedisQuestionAnswerCacheService`
    // (an API-process-only concern this worker never actually calls, but
    // Nest still constructs every provider a loaded module declares).
    RedisModule,
    WinstonModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (appConfig: AppConfigService) =>
        buildWinstonOptions(appConfig.nodeEnv),
    }),
    QueuesModule,
    TranscodeWorkerModule,
    EmbeddingWorkerModule,
  ],
})
export class WorkerModule {}
