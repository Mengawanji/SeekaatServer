import { NestFactory } from '@nestjs/core';
import type { LoggerService } from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { AppModule } from './app.module';

/**
 * Separate process from the API (coding-standards.md §10) for RabbitMQ
 * consumers / scheduled jobs. No HTTP listener — just an application
 * context kept alive by its open DB/Redis/RabbitMQ connections. Consumers
 * and jobs register themselves as providers on modules imported here as
 * each feature module (uploads' FFmpeg queue, ai's embedding queue, chat's
 * escalation sweep, etc.) is built.
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    bufferLogs: true,
  });

  const logger = app.get<LoggerService>(WINSTON_MODULE_NEST_PROVIDER);
  app.useLogger(logger);
  app.enableShutdownHooks();

  logger.log('SEEKAAT worker started', 'Bootstrap');
}

void bootstrap();
