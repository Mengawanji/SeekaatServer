import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { WinstonModule } from 'nest-winston';
import Redis from 'ioredis';
import { AppConfigModule } from './config/app-config.module';
import { AppConfigService } from './config/app-config.service';
import { buildWinstonOptions } from './config/winston.config';
import { PrismaModule } from './database/prisma/prisma.module';
import { RedisModule } from './database/redis/redis.module';
import { REDIS_CLIENT } from './database/redis/redis.constants';
import { HealthModule } from './health/health.module';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { AppThrottlerGuard } from './guards/app-throttler.guard';
import { CorrelationIdMiddleware } from './interceptors/correlation-id.middleware';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { InstructorsModule } from './modules/instructors/instructors.module';
import { CoursesModule } from './modules/courses/courses.module';
import { LessonsModule } from './modules/lessons/lessons.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { StudentsModule } from './modules/students/students.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ChatModule } from './modules/chat/chat.module';
import { AiModule } from './modules/ai/ai.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AdminModule } from './modules/admin/admin.module';
import { CertificateIssuanceSweepModule } from './jobs/certificate-issuance/certificate-issuance-sweep.module';
import { EscalationSweepModule } from './jobs/escalation-sweep/escalation-sweep.module';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    RedisModule,
    WinstonModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (appConfig: AppConfigService) =>
        buildWinstonOptions(appConfig.nodeEnv),
    }),
    JwtModule.registerAsync({
      global: true,
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (appConfig: AppConfigService) => ({
        secret: appConfig.jwt.accessSecret,
        // jsonwebtoken's SignOptions#expiresIn is typed as a template-literal
        // union (e.g. `${number}m`) — our value is validated at boot by
        // env.schema.ts but is a plain string as far as TS can see here.
        signOptions: {
          expiresIn: appConfig.jwt.accessExpiresIn as unknown as number,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [REDIS_CLIENT, AppConfigService],
      // `NODE_ENV=test` relaxes both tiers: e2e suites share one
      // Redis-backed counter (per throttler name) across every spec file
      // hitting the same routes from the same test IP, which would
      // otherwise 429 well before any individual test's own request volume
      // is a concern. Production/development keep the real
      // brute-force-protection limits (coding-standards.md §5). Note:
      // per-route `@Throttle()` overrides (e.g. AUTH_THROTTLE) take
      // precedence over this default and must apply the same relaxation
      // themselves — see auth.constants.ts.
      useFactory: (redis: Redis, appConfig: AppConfigService) => ({
        throttlers: [
          {
            name: 'default',
            ttl: 60_000,
            limit: appConfig.nodeEnv === 'test' ? 10_000 : 100,
          },
          {
            name: 'strict',
            ttl: 60_000,
            limit: appConfig.nodeEnv === 'test' ? 10_000 : 10,
          },
        ],
        storage: new ThrottlerStorageRedisService(redis),
      }),
    }),
    // Powers `@Cron()` in jobs/certificate-issuance's and (as of Phase 9)
    // jobs/escalation-sweep's safety-net sweeps (folder-structure.md).
    // `jobs/embedding-worker` (Phase 10) and `jobs/transcode-worker` are
    // both purely RabbitMQ-consumer-driven, run only in the separate worker
    // process (worker.module.ts), and are never imported here.
    ScheduleModule.forRoot(),
    HealthModule,
    AuthModule,
    UsersModule,
    InstructorsModule,
    CoursesModule,
    LessonsModule,
    UploadsModule,
    StudentsModule,
    PaymentsModule,
    ChatModule,
    AiModule,
    NotificationsModule,
    AdminModule,
    CertificateIssuanceSweepModule,
    EscalationSweepModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
