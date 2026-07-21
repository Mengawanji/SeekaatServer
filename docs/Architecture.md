# SEEKAAT — Architecture

This document is the authoritative architectural reference for implementing SEEKAAT. It is written to be read by an engineer (human or AI) who has no other context and must implement the system correctly. If any other doc in `docs/` conflicts with this one on a cross-cutting concern, this document wins.

## 1. Product Shape

SEEKAAT is a **single-tenant, public-marketplace** online learning platform (Coursera-style), not a white-label multi-org LMS. One shared course catalog, one pool of users. No `tenantId`/org isolation exists anywhere in the system — do not add it.

Every lesson has a persistent AI tutoring chat, scoped **per (student, course)**, not per lesson. The AI answers using Retrieval-Augmented Generation (RAG) over lesson content. Low-confidence answers escalate to the course's instructor.

## 2. Tech Stack

| Concern | Choice |
|---|---|
| Framework | NestJS (TypeScript) |
| Database | PostgreSQL + pgvector extension |
| ORM | Prisma |
| Cache | Redis |
| Message broker | RabbitMQ |
| Realtime | Socket.IO (with Redis adapter for horizontal scaling) |
| Auth | JWT (access + refresh) via Passport |
| Object storage | AWS S3 |
| CDN / video delivery | CloudFront (signed URLs) |
| Video processing | FFmpeg (HLS transcode, run in a worker process) |
| AI | OpenAI (chat completion, streaming) |
| Embeddings | `text-embedding-3-large` (3072 dimensions) |
| Vector search | pgvector (HNSW index) |
| Payments | Stripe |
| Logging | Winston (structured JSON) |
| API docs | Swagger / OpenAPI |
| Containerization | Docker + Docker Compose |
| CI/CD | GitHub Actions |
| Hosting | Render (API + workers), S3 + CloudFront (media) |

## 3. Architectural Style

- **Clean Architecture** layering inside every module: `presentation → application → domain → infrastructure`, dependencies point inward (presentation depends on application, application depends on domain abstractions, infrastructure implements those abstractions — never the reverse).
- **DDD tactically, not ceremonially**: bounded contexts define module boundaries and aggregate roots define transactional consistency boundaries. Not every module gets a rich domain model — simple CRUD modules (e.g. `users`) keep a thin domain layer; modules with real invariants (e.g. `payments`, `ai`, `chat`) get one.
- **CQRS is scoped, not platform-wide.** Applied only to:
  - `ai` module (command: generate answer / write message; query: retrieve conversation history, retrieve relevant chunks)
  - `chat` module (same conversation aggregate, command/query split for write-heavy message ingestion vs. paginated read-heavy history)
  - `instructors` analytics (read-heavy aggregation queries, kept separate from the instructor profile write path)

  Every other module uses a conventional **Controller → Service → Prisma Repository** structure. Do not introduce `@nestjs/cqrs` command/query buses outside these three areas — it is unjustified complexity elsewhere.
- **Event-driven backbone.** Cross-bounded-context side effects are never direct service-to-service calls. They are domain events published to RabbitMQ and consumed by the owning module. See `dependency-graph.md` for the full event table. This is what keeps the module dependency graph acyclic despite real business coupling (e.g., a completed payment must create an enrollment, but `payments` never imports `students`).

## 4. Bounded Contexts

| Context | Aggregate Roots | Owning Module(s) |
|---|---|---|
| Identity & Access | `User`, `InstructorProfile` | `auth`, `users`, `instructors` |
| Catalog | `Course` (+ `Category`, `Section`, `Review`) | `courses` |
| Catalog (lesson detail) | `Lesson` | `lessons` |
| Learning | `Enrollment` (+ `Progress`, `Bookmark`, `Note`, `Certificate`) | `students` |
| AI Tutoring | `Conversation` (+ `Message`, `Escalation`), `KnowledgeChunk` | `chat` (surface), `ai` (engine) |
| Commerce | `Purchase`, `Refund` | `payments` |
| Media | `Asset`, `TranscodeJob` | `uploads` |
| Notifications | `Notification` | `notifications` |
| Cross-cutting | — (no owned aggregate) | `admin` |

## 5. Security Architecture

- **Password hashing**: Argon2id, never bcrypt/MD5/SHA.
- **JWT**: short-lived access token (~15 min), long-lived refresh token (~30 days) delivered as an **httpOnly, `SameSite=Strict` cookie** (not in response body). This was chosen over body-delivery specifically to protect against XSS token theft.
- **Refresh rotation**: every refresh issues a new token and revokes the old one. Tokens are grouped by `familyId`; if a already-rotated-out token is replayed, the entire family is revoked (theft detection).
- **OAuth (Google)**: on first Google login, auto-link to an existing `User` by verified email rather than creating a duplicate identity.
- **RBAC**: `Role` enum (`STUDENT`, `INSTRUCTOR`, `ADMIN`) enforced via a `RolesGuard` + `@Roles()` decorator. Resource-level ownership (e.g., an instructor editing only their own course) is enforced in the application service layer, not the guard.
- **Instructor approval**: manual admin review. `InstructorProfile.status` starts `PENDING`; a `STUDENT` cannot act as `INSTRUCTOR` on any endpoint until `APPROVED`.
- **Rate limiting**: `@nestjs/throttler` backed by a **Redis store** (required — in-memory throttling does not work correctly across multiple Render instances). Tiered: strict on `/auth/*` and `/chat` message sending (OpenAI cost control + brute force protection), moderate elsewhere.
- **CSRF**: mitigated primarily by `SameSite=Strict` on the refresh cookie. Because the API is otherwise stateless-JWT-in-header for regular requests, classic CSRF tokens are only needed on the OAuth callback redirect flow.
- **Input validation**: every endpoint validates via `class-validator` DTOs through a **global `ValidationPipe`** (`whitelist: true, forbidExpectNonWhitelisted: true, transform: true`).
- **File upload security**: presigned S3 URLs scoped to a specific key/content-type/size, never direct server-side file streaming from the client. MIME type validated both client-declared and server-verified (magic-byte sniff) before marking an `Asset` as `PENDING → PROCESSING`.
- **Signed CloudFront URLs**: all video/PDF playback URLs are signed with a short expiry, generated per-request, never long-lived public URLs.
- **Secrets**: environment variables only, validated at boot (see `coding-standards.md` §Environment Validation). No secret ever committed, logged, or returned in an API response.
- **Audit logging**: every admin action (`AuditAction` enum) is written to `AuditLog` with actor, target, and metadata — required for user suspension, instructor approval/rejection, course approval/rejection, refund decisions, review removal.
- **SQL injection**: mitigated structurally by using Prisma's parameterized query builder for all standard queries. Raw SQL is used only for two specific cases — the pgvector similarity query and the `tsvector` full-text search query — both of which MUST use Prisma's tagged-template `$queryRaw` (parameterized), never string concatenation.

## 6. AI / RAG Architecture

1. **Ingestion**: when lesson content changes (`Lesson.contentHash` changes) or an escalation is answered and marked eligible, the `ai` module's embedding pipeline chunks the source text, calls OpenAI `text-embedding-3-large`, and stores rows in `KnowledgeChunk` (`sourceType: LESSON_CONTENT | INSTRUCTOR_ANSWER`).
2. **Retrieval**: on a student question, the `ai` module runs a pgvector cosine-similarity query (HNSW index) scoped to the lesson's course, returning top-k chunks.
3. **Generation**: retrieved chunks are injected into the OpenAI chat completion prompt. The model is required to return a structured response: `{ answer: string, confidence: number (0–10), needsEscalation: boolean }`.
4. **Confidence gate**: if `confidence <= 3.5` OR the model sets `needsEscalation: true`, an `Escalation` row is created (`status: OPEN`, `expiresAt: now + 7 days`), the course's single instructor is notified, and the `Conversation.status` is set to `ESCALATED`.
5. **Escalation resolution**: instructor answers within the app. Answer is stored on `Escalation.instructorAnswer`, `status → ANSWERED`, student is notified, and the answer becomes eligible for re-embedding (`sourceType: INSTRUCTOR_ANSWER`) — closing the feedback loop into the same course's knowledge base.
6. **Expiry sweep**: a scheduled job (`jobs/escalation-sweep`) runs periodically, transitions any `OPEN` escalation past `expiresAt` to `EXPIRED`, and notifies the student that no answer was received.
7. **Streaming**: AI responses stream token-by-token over the existing Socket.IO `/chat` namespace (`message:chunk` events) rather than a separate SSE transport — one realtime transport for the whole app.
8. **Cost control**: per-user rate limiting on message-send, plus a cache (Redis) keyed on a normalized-question hash per lesson to short-circuit near-duplicate questions before calling OpenAI.

## 7. Scaling & Reliability

- **Stateless API pods**: no in-memory session state; horizontal scaling on Render is safe by default.
- **Socket.IO Redis adapter**: mandatory once more than one API instance is running, or WebSocket clients on different pods can't see each other's events (critical for chat + notifications).
- **Video pipeline**: client requests a presigned S3 URL → uploads directly to S3 → API enqueues a `TranscodeJob` on RabbitMQ → a separate FFmpeg worker process consumes it, transcodes to HLS renditions, writes back to S3 → `Asset.status = READY` → CloudFront serves via signed URL. The API process never touches raw video bytes.
- **Idempotency**: Stripe webhook handler is idempotent on `stripePaymentIntentId`/`stripeCheckoutSessionId` (unique constraints in schema) to safely handle Stripe's at-least-once delivery.
- **Transactional integrity**: any multi-table write (e.g., purchase completion + enrollment creation, escalation answer + re-embedding eligibility flag) is wrapped in `prisma.$transaction`.
- **Retry/backoff & DLQ**: RabbitMQ consumers (transcode jobs, embedding jobs) use bounded retry with exponential backoff; after max attempts, message routes to a dead-letter queue for manual inspection.
- **Connection pooling**: Prisma's connection pool is explicitly sized per instance (`connection_limit` in `DATABASE_URL`) with headroom calculated against Render's max instance count × pool size vs. Postgres `max_connections` — must not be left at Prisma defaults in production.
- **Graceful shutdown**: `app.enableShutdownHooks()`; on `SIGTERM` (Render redeploy), stop accepting new WebSocket connections, drain in-flight RabbitMQ consumer acks, close the Prisma connection pool last.

## 8. Non-Goals for v1

Explicitly out of scope — do not build these unless requirements change:
- Quizzes (removed from MVP scope entirely)
- Instructor payouts / revenue share (purchases/refunds are platform-side only)
- Multi-currency / Stripe Tax
- Multi-tenancy / org isolation
- Push notifications (mobile FCM/APNs)
- External search engine (Elasticsearch/Algolia) — Postgres full-text search only