import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';

// Render instance count × this pool size must stay under Postgres
// max_connections with headroom — see coding-standards.md / architecture.md §7.
// Sized conservatively for a single instance; revisit alongside deployment topology.
const CONNECTION_LIMIT = 10;
const POOL_TIMEOUT_SECONDS = 20;

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  // `appConfig` is referenced (not `this.appConfig`) before `super()` — legal
  // because constructor parameters are bound at call time, independent of
  // `this`. Keeps DATABASE_URL access going through AppConfigService instead
  // of `process.env` directly (coding-standards.md §7).
  constructor(appConfig: AppConfigService) {
    super({
      datasourceUrl: PrismaService.withPoolParams(appConfig.databaseUrl),
    });
  }

  private static withPoolParams(url: string): string {
    const withParams = new URL(url);
    withParams.searchParams.set('connection_limit', String(CONNECTION_LIMIT));
    withParams.searchParams.set('pool_timeout', String(POOL_TIMEOUT_SECONDS));
    return withParams.toString();
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Prisma connected');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma disconnected');
  }
}
