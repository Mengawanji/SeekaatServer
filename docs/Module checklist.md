# SEEKAAT — Module Checklist

A module is not "done" until every applicable box below is checked. Use one copy of the **Per-Module Checklist** section per module from `implementation-plan.md`. The **Cross-Cutting Checklist** is completed once, in Phase 0, and re-verified during Phase 13.

## Per-Module Checklist

Copy this block for each of: `auth`, `users`, `instructors`, `courses`, `lessons`, `uploads`, `students`, `payments`, `chat`, `ai`, `notifications`, `admin`.

### Domain & Application
- [ ] Domain entities defined (where the module warrants a real domain layer — see `folder-structure.md`)
- [ ] Repository interface(s) defined in `domain/` (or `application/` for thin modules)
- [ ] Application service(s) implement one cohesive use-case area each — no god-service
- [ ] Domain events this module **publishes** are defined and match `dependency-graph.md`'s event table exactly (name, payload shape)
- [ ] Domain events this module **consumes** have a registered handler

### Infrastructure
- [ ] Prisma repository implementation(s) — no `PrismaService` injected anywhere outside `infrastructure/persistence`
- [ ] Any raw SQL (`$queryRaw` only, never string-concatenated) reviewed for correctness and parameterization
- [ ] External clients (S3, Stripe, OpenAI, Google OAuth) isolated in `infrastructure/external`, mockable via interface

### Presentation
- [ ] Controllers match `api-spec.md` exactly — method, path, status codes, auth level
- [ ] Every route has DTO validation (`class-validator`) on body/query/params
- [ ] Every route has correct guard(s): `JwtAuthGuard` + `RolesGuard`/`@Roles()` as specified by the 🌐/🔒/🔒🎓/🔒👑 legend
- [ ] Ownership checks (🔒🎓 routes) implemented in the service layer, throwing a typed exception → 403
- [ ] Pagination style (`[offset]` vs `[cursor]`) matches `api-spec.md` for each list endpoint
- [ ] Swagger: `@ApiTags`, `@ApiOperation`, `@ApiResponse` (success + primary failure), `@ApiProperty` on all DTO fields

### Security
- [ ] No secret, password hash, or internal ID leaks into a response DTO
- [ ] Rate limit tier applied per `coding-standards.md` (`strict` for `/auth/*` and chat message-send, `moderate` elsewhere)
- [ ] Any admin-triggered state change writes an `AuditLog` row in the same transaction

### Testing
- [ ] Unit tests for every application service method, mocked repository interfaces
- [ ] Integration/e2e tests against dockerized test Postgres, exercising real HTTP + Prisma
- [ ] Coverage ≥ 80% on `application/services` and `domain/`
- [ ] Webhook/consumer modules (`payments`, event consumers) have a dedicated idempotency/retry test

### Module-Specific Exit Criteria

Copy the specific exit criterion from `implementation-plan.md` for this module here and confirm it explicitly, e.g.:
- [ ] *(auth)* Replaying a rotated-out refresh token revokes the entire token family
- [ ] *(courses)* Course state transitions are enforced server-side regardless of client-sent status
- [ ] *(lessons)* Editing lesson content with no actual change does not emit a redundant `LessonContentUpdatedEvent`
- [ ] *(uploads)* A video asset reaches `READY` end-to-end in an integration test; signed URLs expire correctly
- [ ] *(students)* Completing the last lesson issues exactly one `Certificate`, idempotently
- [ ] *(payments)* Duplicate Stripe webhook delivery does not create a duplicate `Purchase`
- [ ] *(chat)* Cross-instance WebSocket delivery works via the Redis adapter
- [ ] *(ai)* A question with no relevant lesson content escalates rather than hallucinating a confident answer
- [ ] *(notifications)* Every published event type has a matching tested consumer
- [ ] *(admin)* Every orchestrated action writes exactly one audit log row atomically with its state change

---

## Cross-Cutting Checklist (Phase 0 + re-verified Phase 13)

### Infrastructure
- [ ] `docker-compose.yml` — API, worker, Postgres (pgvector), Redis, RabbitMQ all start clean via `docker compose up`
- [ ] `docker-compose.test.yml` — lean variant for CI, no API/worker containers
- [ ] Multi-stage `Dockerfile`, non-root final-stage user
- [ ] Environment schema validated at boot; app refuses to start on missing/invalid vars
- [ ] `PrismaService` connection pool sized explicitly (not left at default) with documented reasoning

### Global Middleware & Guards
- [ ] Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`)
- [ ] Global exception filter producing the standard error envelope
- [ ] Helmet applied globally
- [ ] CORS allowlist configured (no wildcard origin in production), `credentials: true`
- [ ] `@nestjs/throttler` backed by Redis storage, tiered correctly
- [ ] Correlation-ID interceptor present on every request/response and in every log line
- [ ] Winston structured JSON logging, no `console.log` in application code

### Observability & Reliability
- [ ] `/health/live` and `/health/ready` (`@nestjs/terminus`) checking DB, Redis, RabbitMQ
- [ ] Graceful shutdown: Prisma pool closed last, in-flight RabbitMQ consumers drained, WebSocket connections stopped from accepting new ones first
- [ ] RabbitMQ consumers have bounded retry + dead-letter queue routing
- [ ] Stripe webhook and all queue consumers verified idempotent

### CI/CD
- [ ] GitHub Actions: lint → unit → integration (against `docker-compose.test.yml`) → build → image push
- [ ] Migration safety check step (no destructive migration applied without an explicit flag/approval)
- [ ] Coverage gate enforced (80% on `application/services` + `domain/`)

### Documentation Hygiene
- [ ] Any deviation from `api-spec.md` discovered during implementation is corrected in `api-spec.md` in the same PR, not left to drift
- [ ] Any new event added beyond `dependency-graph.md`'s table is added to that table in the same PR
- [ ] Any schema change is reflected in both `prisma/schema.prisma` and the embedded copy in `database-schema.md`