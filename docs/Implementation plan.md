# SEEKAAT — Implementation Plan

Build strictly in this order. Each phase assumes every prior phase is complete and its tests pass — do not start a module whose dependencies (per `dependency-graph.md`) aren't in place, and do not skip ahead because a later module "seems easier."

## Phase 0 — Infrastructure Foundation

Nothing in Phase 1+ can be built correctly without this in place first.

- [ ] `docker-compose.yml`: Postgres (pgvector extension pre-installed via init script), Redis, RabbitMQ, API, worker
- [ ] `docker-compose.test.yml`: lean Postgres + Redis + RabbitMQ for CI/integration tests
- [ ] `prisma/schema.prisma` committed, first migration run (`prisma migrate dev`), HNSW index + FTS trigger raw SQL added per `database-schema.md` §3
- [ ] `config/` — environment schema (Joi/Zod) + typed `ConfigService`, app fails to boot on missing/invalid env vars
- [ ] `database/prisma/` — `PrismaModule` (global), `PrismaService` with `$connect`/`$disconnect` lifecycle hooks
- [ ] `common/` — base exception classes, global response types
- [ ] `filters/` — global exception filter, standard error envelope
- [ ] `guards/` — `JwtAuthGuard`, `RolesGuard` (stubs; wired fully once `auth` exists)
- [ ] `interceptors/` — logging interceptor; correlation-ID middleware (runs before guards, see `coding-standards.md` §6)
- [ ] `decorators/` — `@Roles()`, `@CurrentUser()`, `@Public()`
- [ ] Winston `LoggerModule`, global
- [ ] `main.ts` — global `ValidationPipe`, Helmet, CORS, Swagger mount (`/api/docs`, prod-gated), `enableShutdownHooks()`
- [ ] `@nestjs/terminus` health module — `/health/live`, `/health/ready`
- [ ] `@nestjs/throttler` + Redis storage adapter, default tier configured
- [ ] `queues/config/` — RabbitMQ exchange/queue/DLQ declarations
- [ ] GitHub Actions: lint → unit test → integration test (against `docker-compose.test.yml`) → build → Docker image push
- [ ] **Exit criteria**: app boots, `/health/ready` returns 200 with all three dependencies green, CI pipeline runs green on an empty-but-structured `src/`

## Phase 1 — `auth`

- Register, login, refresh rotation (with `familyId` reuse detection), logout/logout-all, Google OAuth (auto-link by email), email verification, password reset
- Argon2id hashing, httpOnly refresh cookie
- **Exit criteria**: full auth flow covered by integration tests including token-family revocation on replay detection

## Phase 2 — `users`

- Profile CRUD, admin user list (`[offset]`), suspend/reinstate with audit logging
- **Exit criteria**: `RolesGuard` fully wired and tested against real `users` data (not stubs)

## Phase 3 — `instructors`

- Application flow (`PENDING → APPROVED/REJECTED`), admin review queue, instructor analytics query service
- **Exit criteria**: a `STUDENT` cannot access any `INSTRUCTOR`-gated endpoint pre-approval; analytics query returns correct aggregates against seeded data

## Phase 4 — `courses`

- Category CRUD, Course CRUD + state machine (`DRAFT → IN_REVIEW → PUBLISHED → ARCHIVED`), submit-for-review validation (≥1 section, ≥1 lesson), admin approve/reject, Postgres FTS search, reviews (enrollment-gated write)
- Publishes `CoursePublishDecidedEvent` (consumed later by `notifications` and `ai`)
- **Exit criteria**: state machine transitions enforced server-side regardless of client-sent status; FTS search returns relevance-ranked results

## Phase 5 — `lessons`

- Section CRUD, Lesson CRUD (mixed video/PDF/markdown content), `contentHash` computation on save, publishes `LessonContentUpdatedEvent` on change
- **Exit criteria**: editing lesson content is confirmed (via event assertion in tests) to trigger exactly one re-embedding event per meaningful change, not on every save if content is unchanged

## Phase 6 — `uploads`

- Presigned S3 URL issuance (scoped by content-type/size), upload-complete confirmation, `TranscodeJob` enqueue for video, FFmpeg worker (separate process) consuming the queue, CloudFront signed URL generation
- **Exit criteria**: a video asset can go `PENDING → PROCESSING → READY` end-to-end against a real (or LocalStack-simulated) S3 bucket in an integration test; signed URLs expire correctly

## Phase 7 — `students`

- Enrollment, Progress (with resume position), Bookmark, Note, Certificate issuance (100% completion trigger + PDF generation + nanoid verification code)
- Consumes `PurchaseCompletedEvent` (from `payments`, built next — stub the event contract now, wire the real producer in Phase 8)
- **Exit criteria**: marking the last incomplete lesson complete deterministically issues exactly one `Certificate`; public verification endpoint works with no auth

## Phase 8 — `payments`

- Stripe Checkout session creation, webhook handler (idempotent on `stripePaymentIntentId`), publishes `PurchaseCompletedEvent`, refund request (7-day window enforcement), admin refund approval executing the real Stripe refund
- **Exit criteria**: replaying the same Stripe webhook payload twice does not create a duplicate `Purchase`/`Enrollment`; refund request outside the window returns 422 before any Stripe call is made

## Phase 9 — `chat`

- Conversation get-or-create (persistent per student+course), Message persistence, Socket.IO gateway with Redis adapter, cursor-paginated history, Escalation creation/answer/expiry-sweep job
- Command/query split (`SendMessageCommand`, `GetConversationHistoryQuery`) — this is where `@nestjs/cqrs` is first introduced
- **Exit criteria**: two API instances behind the Redis Socket.IO adapter both correctly deliver a message sent from a client connected to the other instance (this specifically validates horizontal-scaling correctness, not just single-instance behavior)

## Phase 10 — `ai`

- Embedding pipeline (chunking + OpenAI `text-embedding-3-large` calls) consuming `LessonContentUpdatedEvent` and `EscalationAnsweredEvent`
- pgvector retrieval service (HNSW similarity query)
- OpenAI chat completion with structured `{answer, confidence, needsEscalation}` output, streaming to `chat`'s gateway
- Confidence gate (`<= 3.5` → escalate), per-user rate limiting, near-duplicate-question cache in Redis
- **Exit criteria**: a question with no matching lesson content in the vector store reliably triggers escalation (not a hallucinated confident answer); re-embedding after a lesson edit measurably changes retrieval results in a test fixture

## Phase 11 — `notifications`

- Event consumers for every event in `dependency-graph.md`'s event table, email delivery, in-app persistence, WebSocket push (`/notifications` namespace)
- **Exit criteria**: every event type listed in `dependency-graph.md` has a corresponding, tested consumer — this phase is a good point to grep the codebase for `publish(` calls and confirm each has a matching `@EventPattern`/consumer

## Phase 12 — `admin`

- Composition layer wiring the already-built admin actions across modules (user suspend/reinstate, instructor approve/reject, course approve/reject, refund approve/reject, review removal) behind a single `AdminOrchestrationService`, plus the platform-wide reports endpoint
- **Exit criteria**: every action in this module writes exactly one `AuditLog` row in the same transaction as the underlying state change

## Phase 13 — Hardening Pass (whole system)

Not a module — a cross-cutting pass before calling v1 done:
- [ ] Load test to confirm the 10,000-concurrent-learner target against the Socket.IO Redis adapter and connection pool sizing
- [ ] Confirm every list endpoint enforces its `limit` max
- [ ] Confirm Swagger is prod-gated
- [ ] Security review pass against `coding-standards.md` §5 line-by-line
- [ ] Confirm graceful shutdown drains in-flight RabbitMQ consumers under simulated `SIGTERM` during load
- [ ] Confirm DLQ routing works for both transcode and embedding job failure paths

## Notes on Parallelization

Phases 1–3 are strictly sequential (each needs the prior). From Phase 4 onward, `uploads` (Phase 6) has no dependency on `courses`/`lessons` and could technically be built in parallel by a second engineer — but `lessons` (Phase 5) depends on it, so if parallelizing, land `uploads` no later than alongside `lessons`, not after.