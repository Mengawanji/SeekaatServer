import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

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

  constructor() {
    super({
      datasourceUrl: PrismaService.withPoolParams(process.env.DATABASE_URL),
    });
  }

  private static withPoolParams(url: string | undefined): string {
    if (!url) {
      throw new Error('DATABASE_URL is not set');
    }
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
