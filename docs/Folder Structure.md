# SEEKAAT — Folder Structure

This is the canonical folder layout. Do not deviate from it without updating this document in the same change.

```
src/
├── main.ts                          # bootstrap, global pipes/filters/interceptors, Swagger, shutdown hooks
├── common/
│   ├── base-classes/                # e.g. PaginatedResponseDto, BaseController helpers
│   ├── constants/
│   ├── exceptions/                  # custom domain exceptions (e.g. OwnershipViolationException)
│   ├── pipes/                       # custom pipes beyond the global ValidationPipe
│   └── types/                       # shared TS types/interfaces
├── config/                          # env schema (Joi/Zod), typed ConfigService wrapper, Winston options factory
├── database/
│   ├── prisma/                      # PrismaService, PrismaModule (global, exported everywhere)
│   └── redis/                       # shared ioredis client (global) — health checks, throttler storage, later: cache/adapter
├── health/                          # @nestjs/terminus HealthController (/health/live, /health/ready) + custom indicators
├── jobs/                            # scheduled/cron-style jobs (not request-triggered)
│   ├── escalation-sweep/            # marks OPEN escalations past expiresAt as EXPIRED
│   ├── certificate-issuance/        # safety-net sweep in case event-driven issuance is missed
│   └── embedding-worker/            # consumes LessonContentUpdatedEvent / EscalationAnsweredEvent /
│                                    #   CoursePublishDecidedEvent (bulk-embed on first publish)
├── queues/                          # RabbitMQ wiring
│   ├── queues.module.ts             # registers RabbitMQModule: shared exchanges + DLQ (Phase 0 scope)
│   ├── config/                      # exchange/queue/binding name constants, DLQ config
│   ├── producers/                   # thin wrappers modules use to publish events
│   └── consumers/                   # cross-module consumers not owned by a single feature module
├── interceptors/                    # logging interceptor, response transform; also houses the
│                                    #   correlation-id middleware (Express middleware, not an
│                                    #   interceptor — must run before guards, see coding-standards.md §6)
├── filters/                         # global exception filter (standard error envelope)
├── guards/                          # JwtAuthGuard, RolesGuard
├── decorators/                      # @Roles(), @CurrentUser(), @Public()
├── utils/                           # pure helper functions (hashing, slugify, nanoid wrapper, etc.)
├── websocket/                       # RedisIoAdapter (main.ts) — added during Phase 9 (`chat`); not in the
│                                    #   original tree. Cross-cutting Socket.IO/Redis-adapter bootstrap
│                                    #   infra used only by main.ts, the same kind of addition as
│                                    #   `health/`/`database/redis/` in Phase 0 (see rule 6 below) — it
│                                    #   isn't owned by `chat` itself since any future WS gateway
│                                    #   (`notifications`, Phase 11) reuses the same adapter.
└── modules/
    ├── auth/
    ├── users/
    ├── instructors/
    ├── courses/
    ├── lessons/
    ├── students/
    ├── uploads/
    ├── payments/
    ├── admin/
    ├── notifications/
    ├── chat/                        # CQRS module
    └── ai/                          # CQRS module
```

## Standard Module Template

Used by: `auth`, `users`, `instructors`, `courses`, `lessons`, `students`, `uploads`, `payments`, `admin`, `notifications` (notifications omits `commands`/`queries`, see below).

```
modules/<name>/
├── <name>.module.ts
├── presentation/
│   └── controllers/                 # HTTP controllers, DTO validation happens here via pipes
├── application/
│   ├── dto/                        # class-validator/class-transformer request & response DTOs
│   ├── services/                   # one service per cohesive use-case area (not one god-service)
│   └── mappers/                    # Prisma model ↔ domain entity ↔ response DTO mapping
├── domain/
│   ├── entities/                   # rich domain models where real invariants exist; thin modules
│   │                                #   may skip this and use Prisma types directly — justify in code review
│   └── events/                     # domain event classes this module publishes
├── infrastructure/
│   ├── persistence/                # Prisma repository implementations, raw SQL where needed
│   └── external/                   # S3 client, Stripe client, Google OAuth strategy, etc.
└── __tests__/                       # unit + integration tests colocated per module
```

`notifications` is "standard-lite": it has `application/events/` (event handlers) instead of a full command/query split, since it has no meaningful "query" surface beyond simple list/read-status CRUD.

## CQRS Module Template

Used by: `chat`, `ai`.

```
modules/<name>/
├── <name>.module.ts
├── presentation/
│   ├── controllers/                 # REST: history/read endpoints
│   └── gateways/                    # Socket.IO gateway (chat only; ai has no gateway of its own)
├── application/
│   ├── commands/                    # e.g. SendMessageCommand + handler, AnswerEscalationCommand + handler
│   ├── queries/                     # e.g. GetConversationHistoryQuery + handler
│   ├── events/                      # event handlers this module subscribes to (EscalationCreatedEvent, etc.)
│   └── dto/
├── domain/
│   ├── entities/
│   └── events/                      # domain events this module publishes
├── infrastructure/
│   ├── persistence/                 # Conversation/Message/Escalation repos (chat); KnowledgeChunk repo (ai)
│   └── external/
│       ├── embedding/               # ai only — OpenAI embeddings client
│       ├── retrieval/               # ai only — pgvector similarity query service
│       └── llm/                     # ai only — OpenAI chat completion client (streaming)
└── __tests__/
```

## Rules

1. **Presentation never talks to Prisma directly.** Controllers/gateways call application services or dispatch commands/queries — never `infrastructure/persistence` directly.
2. **Domain has no framework imports.** No `@Injectable()`-decorated classes, no Prisma types, inside `domain/entities`. Domain entities are plain TypeScript classes.
3. **Infrastructure implements interfaces defined in `domain`** (or `application` for simpler modules) — this is what makes repositories swappable/mockable in tests.
4. **Cross-module imports only flow in the direction shown in `dependency-graph.md`.** If a new feature seems to require a reverse-direction import, it's a signal the interaction should be an event instead — raise it, don't silently add the import.
5. **One `__tests__` folder per module**, not a parallel top-level `test/` tree mirroring `src/` — keeps tests next to the code they verify, consistent with the "integration tests colocated" convention in `coding-standards.md`.
6. **`health/` and `database/redis/` added during Phase 0**, not in the original tree. Neither is a bounded-context module (nothing in `dependency-graph.md` owns them) nor did the original tree have a slot for cross-cutting infra beyond `config/`/`database/prisma/` — `health/` holds the `@nestjs/terminus` liveness/readiness endpoints implementation-plan.md's Phase 0 requires, and `database/redis/` is the single shared `ioredis` client instance used by health checks, throttler storage, and (later) caching/the Socket.IO adapter. Both are global, connection-lifecycle infra of the same kind as `database/prisma/`, so they live alongside it rather than under `modules/`.