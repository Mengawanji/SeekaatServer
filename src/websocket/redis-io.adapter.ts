import { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server, ServerOptions } from 'socket.io';
import type Redis from 'ioredis';

/**
 * Mandatory once more than one API instance is running (architecture.md §7:
 * "Socket.IO Redis adapter ... or WebSocket clients on different pods can't
 * see each other's events"). Relays room broadcasts (`server.to(room).emit()`)
 * across every connected API instance via Redis pub/sub — this is exactly
 * what implementation-plan.md's Phase 9 exit criterion validates: a message
 * delivered to a client connected to a *different* instance than the one
 * that triggered the broadcast.
 *
 * Needs two separate ioredis connections (one for publish, one for
 * subscribe) — a subscribing connection can't issue other Redis commands, so
 * the shared `REDIS_CLIENT` (used for the throttler store, health checks,
 * etc.) is duplicated rather than reused directly.
 */
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor?: ReturnType<typeof createAdapter>;
  private pubClient?: Redis;
  private subClient?: Redis;

  constructor(
    app: INestApplicationContext,
    private readonly redisClient: Redis,
  ) {
    super(app);
  }

  connectToRedis(): void {
    // ioredis connects eagerly on construction (no `lazyConnect`, matching
    // the shared client in `database/redis/redis.module.ts`) — no explicit
    // `.connect()` call needed, unlike the `redis` package's docs example.
    this.pubClient = this.redisClient.duplicate();
    this.subClient = this.redisClient.duplicate();
    this.adapterConstructor = createAdapter(this.pubClient, this.subClient);
  }

  override createIOServer(port: number, options?: ServerOptions): unknown {
    const server = super.createIOServer(port, options) as {
      adapter: (ctor: ReturnType<typeof createAdapter>) => void;
    };
    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }
    return server;
  }

  /**
   * `NestApplication.close()` calls this for every registered WS adapter —
   * without it, the two duplicated pub/sub connections outlive `app.close()`
   * and keep the Node process's event loop alive (discovered as a hanging
   * `jest --config test/jest-e2e.json` run in this suite's own two-instance
   * test: `super.close()` alone tears down the Socket.IO server, but never
   * touches the extra ioredis connections this adapter opened).
   */
  override async close(server: Server): Promise<void> {
    await super.close(server);
    // `.disconnect()`, not `.quit()`: the redis-adapter package may already
    // have an in-flight unsubscribe on `subClient` as part of the server
    // closing (triggered by `super.close()` above) — `.quit()` waits for
    // that pending command's reply and rejects with "Connection is closed"
    // if the socket closes first, which surfaces as an unhandled rejection.
    // `.disconnect()` tears the connection down immediately and returns
    // void, not a promise, so there's nothing to race or reject.
    this.pubClient?.disconnect();
    this.subClient?.disconnect();
  }
}
