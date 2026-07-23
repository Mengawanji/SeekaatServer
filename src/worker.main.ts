import { NestFactory } from '@nestjs/core';
import type { LoggerService } from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { WorkerModule } from './worker.module';

/**
 * Separate process from the API (coding-standards.md §10) for RabbitMQ
 * consumers / scheduled jobs. No HTTP listener — just an application
 * context kept alive by its open DB/RabbitMQ connections. Deliberately
 * bootstraps `WorkerModule`, not `AppModule`: the API must never load a
 * `jobs/*` consumer module (e.g. `TranscodeWorkerModule`), or that queue
 * would be consumed redundantly by both processes.
 */
async function bootstrap() {
  // `bufferLogs: true` (used by main.ts) exists to avoid clobbering output
  // before a custom logger replaces Nest's default one during HTTP app
  // startup. There's no equivalent concern here — `createApplicationContext`
  // has no HTTP listener/guards to protect — and buffering was observed to
  // silently swallow all bootstrap logging (including RabbitMQ consumer
  // registration confirmation) in this context, so it's left off.
  const app = await NestFactory.createApplicationContext(WorkerModule);

  const logger = app.get<LoggerService>(WINSTON_MODULE_NEST_PROVIDER);
  app.useLogger(logger);
  app.enableShutdownHooks();

  logger.log('SEEKAAT worker started', 'Bootstrap');
}

void bootstrap();
