import { Module } from '@nestjs/common';
import { WinstonModule } from 'nest-winston';
import { AppConfigModule } from './config/app-config.module';
import { AppConfigService } from './config/app-config.service';
import { buildWinstonOptions } from './config/winston.config';
import { PrismaModule } from './database/prisma/prisma.module';
import { QueuesModule } from './queues/queues.module';
import { TranscodeWorkerModule } from './jobs/transcode-worker/transcode-worker.module';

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
    WinstonModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (appConfig: AppConfigService) =>
        buildWinstonOptions(appConfig.nodeEnv),
    }),
    QueuesModule,
    TranscodeWorkerModule,
  ],
})
export class WorkerModule {}
