# SEEKAAT — Coding Standards

These are mandatory, not stylistic suggestions. Code review should block on violations of anything in this document.

## 1. Validation

- Every request body/query/param is a **DTO class** decorated with `class-validator` decorators (`@IsEmail`, `@IsUUID`, `@Min`, `@Max`, `@IsEnum`, etc.).
- Every DTO uses `class-transformer`'s `@Expose()`/`@Type()` as needed for nested objects; response DTOs strip internal fields (e.g., `passwordHash` must never appear in a class-transformer-serialized response — enforce via `@Exclude()` on the entity/mapper, not by manual deletion).
- **Global `ValidationPipe`** is registered once in `main.ts`:
  ```ts
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  }));
  ```
  No controller should register its own local validation pipe that duplicates this.

## 2. Database Access

- **All multi-table writes wrapped in `prisma.$transaction`.** Examples that MUST be transactional: purchase completion + enrollment creation; lesson progress update + certificate issuance check; escalation answer + knowledge-chunk eligibility flag; refund approval + Stripe refund record.
- **No raw string-concatenated SQL, ever.** The two places raw SQL is necessary (pgvector similarity search, Postgres FTS query) MUST use Prisma's tagged-template `$queryRaw`/`$queryRawUnsafe`-forbidden pattern — only `$queryRaw` with interpolated parameters, never manual string building.
- Repositories live in `infrastructure/persistence/`, implement an interface defined in `domain/` (or `application/` for thin modules), and are the **only** place `PrismaService` is injected. Application services depend on the repository interface, not `PrismaService` directly.

## 3. Pagination

- **Offset pagination** (`?page=&limit=`) for admin lists and anything where "total count" and "jump to page N" matter: user management, course moderation queue, refund requests, instructor applications.
- **Cursor pagination** (`?cursor=&limit=`) for anything that grows unbounded and is read frequently in a feed-like pattern: chat messages, notifications, bookmarks, notes, course reviews.
- Never return an unbounded list. Every list endpoint has a `limit` with a sane default (20) and a hard max (100) enforced in the DTO (`@Max(100)`).

## 4. Error Handling

- A single **global exception filter** (`filters/`) catches all thrown exceptions and normalizes them into the standard error envelope (see `api-spec.md`).
- Domain-specific exceptions (e.g., `OwnershipViolationException`, `RefundWindowExpiredException`, `InstructorNotApprovedException`) extend a common `DomainException` base class carrying an HTTP status mapping — thrown from application services, never raw `throw new Error(...)`.
- Never leak stack traces or internal error messages to the client in production (`NODE_ENV=production` strips `message` down to a safe generic string for unhandled 500s; validation errors still return their specific `message`).

## 5. Security

- **Argon2id** for password hashing (`argon2` package), tuned parameters (memory cost, iterations) documented in `config/`.
- **JWT**: access token ~15 min TTL, refresh token ~30 days, refresh delivered as httpOnly + `SameSite=Strict` cookie.
- **`@nestjs/throttler` with a Redis storage backend** — required for correctness across multiple horizontally-scaled instances. Configure per-route overrides for the strict tier (`/auth/*`, chat message-send).
- **Helmet** applied globally in `main.ts` (`app.use(helmet())`).
- **CORS** explicitly configured with an allowlist of the Next.js frontend origin(s) — never `origin: '*'` in production, and `credentials: true` is required since refresh tokens are cookie-based.
- **RBAC**: `RolesGuard` + `@Roles(Role.ADMIN)` decorator for role checks. Resource ownership checks (an instructor can only edit their own course) happen in the application service, and must throw `OwnershipViolationException` → 403, not a generic 401.
- **Audit logging**: any handler touching an `AuditAction` enum value must write an `AuditLog` row in the same transaction as the state change it records.
- **File uploads**: never accept raw file bytes through a NestJS controller for large media. Always presigned S3 URL → client uploads directly → server validates completion. Validate declared MIME type against actual content (magic bytes) before transitioning `Asset.status` out of `PENDING`.
- **Secrets**: sourced exclusively from environment variables, validated at boot (see §7). Never hardcoded, never logged (redact in the Winston logger's formatter for known secret-shaped fields).

## 6. Logging

- **Winston**, structured JSON output, one logger instance injected via a custom `LoggerModule` (not `console.log` anywhere in application code).
- Every request gets a **correlation ID** (generated in Express middleware — not an interceptor — if not present in an incoming `X-Correlation-Id` header; middleware runs before guards, so even a request rejected by a guard still gets a correlation ID on its response and log lines), attached to all log lines for that request and included in the error envelope.
- Log levels: `error` for unhandled exceptions and failed background jobs, `warn` for handled domain exceptions (4xx), `info` for meaningful state transitions (course published, purchase completed, escalation created), `debug` for anything else — `debug` must be disabled by default in production config.

## 7. Environment Validation

- All environment variables are declared in a single Joi (or Zod) schema in `config/`, validated **at application boot** via `ConfigModule.forRoot({ validationSchema })`. The app must fail to start — not fail at first use — if a required variable is missing or malformed.
- No module reads `process.env` directly; everything goes through the typed `ConfigService` wrapper in `config/`.

## 8. Swagger

- Every controller class has `@ApiTags()`; every route has `@ApiOperation()`, `@ApiResponse()` for at least the success case and the most likely failure case; every DTO field has `@ApiProperty()` (or `@ApiPropertyOptional()`).
- Swagger UI is mounted at `/api/docs` and must be **disabled or auth-gated in production** (`NODE_ENV=production` check in `main.ts`) — do not expose the full API surface publicly on a production deployment without a decision to do so.

## 9. Testing

- **Unit tests**: every application service method has a corresponding unit test using mocked repository interfaces (never a real Prisma client in a unit test). Colocated in each module's `__tests__/`.
- **Integration/e2e tests**: run against a **dockerized test Postgres** (via `docker-compose.test.yml`), exercising the real Prisma client and real HTTP layer through `supertest`. Required for every module before it is considered "done" per `module-checklist.md`.
- **Coverage gate**: minimum 80% line coverage on `application/services` and `domain/` layers, enforced in CI. Coverage on `infrastructure/` and DTOs is not gated — those are thin/generated-shape code where coverage numbers are not meaningful.
- Webhook handlers (Stripe) and background job consumers get dedicated integration tests simulating at-least-once delivery / retry.
- **`test:e2e` runs serially (`--runInBand`).** Discovered during Phase 11 (`notifications`): every e2e spec file boots its own full `AppModule` against the *same* `docker-compose.test.yml` RabbitMQ instance, and every `@RabbitSubscribe` consumer binds a fixed, hardcoded queue name (`queues/config/rabbitmq.constants.ts`) — under Jest's default parallel workers, two spec files' `AppModule` instances both declare a consumer on the same queue name and end up **competing consumers** on it, so a message published in one file's test can be delivered to a different file's (unrelated) instance instead, never reaching the one the test is asserting against. This was latent since Phase 7/8/9 (`students`/`payments`/`chat` all have RabbitMQ consumers too) but only started failing visibly once a suite (`notifications`) asserted a tight-timeout, single-message publish → consume → WebSocket-push round trip. Running serially is the fix, not a per-suite workaround — parallel workers would still race on shared queue names regardless of which spec triggers it next.

## 10. Docker

- `Dockerfile` uses a multi-stage build (deps → build → slim runtime image), non-root user in the final stage.
- `docker-compose.yml` provisions: API, Postgres (with pgvector extension pre-installed), Redis, RabbitMQ, and a separate worker service (for FFmpeg transcode + embedding jobs) — the worker is a **separate process/container** from the API, not an in-process cron.
- `docker-compose.test.yml` is a lean variant used only by CI/local integration tests (Postgres + Redis + RabbitMQ, no API/worker containers — tests boot the app in-process against these services).

## 11. Health Checks & Graceful Shutdown

- `@nestjs/terminus` provides `/health/live` (process is up) and `/health/ready` (DB, Redis, RabbitMQ connectivity all pass) — Render's health check config points at `/health/ready`.
- `app.enableShutdownHooks()` is called in `main.ts`; on shutdown, stop accepting new Socket.IO connections, then drain in-flight RabbitMQ consumers, then close the Prisma pool last — matching `architecture.md` §7.

## 12. Naming & Style

- Files: `kebab-case.ts`. Classes: `PascalCase`. DTO files suffixed `.dto.ts`, entities `.entity.ts`, repositories `.repository.ts`, controllers `.controller.ts`, services `.service.ts`, gateways `.gateway.ts`, command/query handlers `.handler.ts`.
- One export per file for controllers/services/entities. DTOs may group closely related request/response shapes in one file when trivial (e.g., `login.dto.ts` containing both `LoginRequestDto` and `LoginResponseDto`).
- No `any` in application/domain layers. `unknown` + narrowing, or a proper type, always.
- Prefer composition (small, single-purpose services injected into a use-case service) over one large service per module — matches the "one service per cohesive use-case area" rule in `folder-structure.md`.