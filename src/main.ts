import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { LoggerService } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import type Redis from 'ioredis';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
// eslint-disable-next-line @typescript-eslint/no-require-imports -- passport's CJS singleton export does not survive ESM-interop default/namespace imports here (`.initialize` resolves to undefined at runtime); `require()` is the only import style that preserves its prototype methods.
import passport = require('passport');
import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';
import { HttpExceptionFilter } from './filters/http-exception.filter';
import { LoggingInterceptor } from './interceptors/logging.interceptor';
import { REDIS_CLIENT } from './database/redis/redis.constants';
import { RedisIoAdapter } from './websocket/redis-io.adapter';

const API_PREFIX = 'api/v1';
const HEALTH_ROUTES = ['health/live', 'health/ready'];

async function bootstrap() {
  // `rawBody: true` attaches the unparsed request body as `req.rawBody`
  // (Buffer) alongside the normal parsed `req.body`, for every request —
  // needed by `POST /payments/webhooks/stripe` to verify the
  // `stripe-signature` header against the exact bytes Stripe signed
  // (architecture.md: Stripe webhook handler). Every other route ignores
  // `req.rawBody` and works exactly as before.
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });

  const logger = app.get<LoggerService>(WINSTON_MODULE_NEST_PROVIDER);
  app.useLogger(logger);

  const appConfig = app.get(AppConfigService);

  app.setGlobalPrefix(API_PREFIX, {
    exclude: HEALTH_ROUTES,
  });

  app.use(helmet());
  app.use(cookieParser());
  // Stateless usage only (no passport.session()) — required for AuthGuard('google')'s
  // req.login() call during the OAuth redirect/callback handshake.
  app.use(passport.initialize());
  app.enableCors({
    origin: appConfig.corsOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter(logger, appConfig.isProduction));
  app.useGlobalInterceptors(new LoggingInterceptor(logger));

  // Redis-backed Socket.IO adapter (architecture.md §7) — required once more
  // than one API instance runs, so a `/chat` namespace room broadcast
  // (e.g. `escalation:answered`) reaches a client connected to a *different*
  // instance than the one that triggered it (implementation-plan.md's
  // Phase 9 exit criterion).
  const redisClient = app.get<Redis>(REDIS_CLIENT);
  const redisIoAdapter = new RedisIoAdapter(app, redisClient);
  redisIoAdapter.connectToRedis();
  app.useWebSocketAdapter(redisIoAdapter);

  if (appConfig.swaggerEnabled && !appConfig.isProduction) {
    const config = new DocumentBuilder()
      .setTitle('SEEKAAT API')
      .setDescription(
        'Single-tenant online learning platform with AI tutoring (RAG)',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  // Required teardown order is WS connections stop → RabbitMQ consumers drain
  // → Prisma pool closes last (architecture.md §7 / coding-standards.md §11).
  // Nest calls OnModuleDestroy in the reverse order modules were initialized;
  // since PrismaModule/RedisModule are @Global() and therefore initialized
  // before every feature module that depends on them, they are torn down
  // last automatically. No explicit ordering code is needed today (only
  // Prisma/Redis have shutdown hooks) — this comment is the contract future
  // RabbitMQ-consumer/Socket.IO-gateway modules must not violate.
  app.enableShutdownHooks();

  await app.listen(appConfig.port);
  logger.log(`SEEKAAT API listening on port ${appConfig.port}`, 'Bootstrap');
}

void bootstrap();
