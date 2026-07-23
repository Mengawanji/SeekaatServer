# SEEKAAT — Database Schema

The canonical schema lives at `prisma/schema.prisma` in the repository. This document explains the design decisions behind it and must be updated whenever the schema changes. The full schema is also reproduced below for single-source-of-truth convenience — **the file in `prisma/` is the one Prisma actually reads; if these two ever diverge, `prisma/schema.prisma` is correct and this copy must be updated to match.**

## 1. Design Decisions

- **RBAC via enum + separate profile table.** `Role` (`STUDENT`/`INSTRUCTOR`/`ADMIN`) lives directly on `User` for cheap guard checks. Instructor-only state (approval workflow, credentials, bio) lives in a 1:1 `InstructorProfile` table so `User` stays lean and role-agnostic.
- **Multi-device refresh rotation.** `RefreshToken` has one row per device/session with a `familyId` grouping a rotation chain. Replay of an already-rotated-out token revokes the whole family — this is the standard defense against refresh-token theft.
- **OAuth linking, not a separate identity.** `OAuthAccount` is keyed on `(provider, providerAccountId)` and links to an existing `User` matched by verified email on first Google login — there is intentionally no separate "OAuth user" concept.
- **No course versioning table.** Instructor edits are live; enrolled students see them immediately (per product decision). Instead, `Lesson.contentHash` changes on edit, which is the trigger for the AI re-embedding pipeline — versioning is implicit in "did the hash change," not an explicit version history.
- **RAG storage unifies two knowledge sources.** `KnowledgeChunk.sourceType` distinguishes `LESSON_CONTENT` from `INSTRUCTOR_ANSWER` so both feed the same per-course retrieval pool without needing separate tables or separate retrieval queries.
- **Escalation carries a denormalized `instructorId`.** Since every course has exactly one instructor, denormalizing `Course.instructorId` onto `Escalation` avoids a join on the hot "notify the instructor" path and on the sweep job's expiry query.
- **Certificates use unguessable public codes.** `Certificate.verificationCode` is a nanoid, not the row's sequential/UUID primary key exposed directly, specifically so the public `/certificates/verify/:code` endpoint can't be enumerated.
- **Soft deletes are intentionally limited.** `deletedAt` exists only on `User`, `Course`, and `Review` — entities with audit/legal relevance where "did this exist" matters after removal. Everything else (bookmarks, notes, progress, tokens) hard-deletes; there is no compliance or dispute reason to retain them, and keeping soft-delete everywhere would silently bloat every query with an extra `WHERE deletedAt IS NULL` for no benefit.
- **Polymorphic audit target without a Prisma-level FK.** `AuditLog.targetId`/`targetType` are plain fields, not a relation, because a single admin action can target a `User`, `Course`, `Review`, or `Refund` — a real FK would require a union type Prisma doesn't support. Application code is responsible for validating `targetType` against a known set of strings when writing an audit row.
- **`KnowledgeChunk.embedding` is `halfvec(3072)`, not `vector(3072)`.** Discovered during Phase 0 implementation: pgvector's HNSW index only supports up to 2000 dimensions for the `vector` type, but `text-embedding-3-large` (§Tech Stack, `architecture.md`) produces 3072-dimensional embeddings — a plain `vector(3072)` column cannot be HNSW-indexed at all. `halfvec` (half-precision storage) raises pgvector's HNSW ceiling to 4000 dimensions, which fits. This is pgvector's own documented workaround for this exact case. The embedding model and its full 3072 dimensionality are unchanged; only the on-disk/index storage representation changed, at the cost of half-precision floats (negligible for cosine-similarity ranking). Every `$queryRaw` touching `embedding` must cast the query vector to `::halfvec`, not `::vector` (see §3.4 below).

## 2. Indexing Strategy

| Table | Index | Why |
|---|---|---|
| `users` | `role`, `email` | Role-filtered admin queries; login lookup |
| `courses` | `status`, `categoryId`, `instructorId`, GIN on `searchVector` | Catalog filtering; full-text search |
| `sections` / `lessons` | `(parentId, order)` composite | Ordered retrieval within a course/section |
| `enrollments` | `studentId`, `courseId`, unique `(studentId, courseId)` | "My enrollments" list; prevent duplicate enrollment |
| `conversations` | unique `(studentId, courseId)` | Enforces the one-thread-per-course invariant at the DB level, not just app logic |
| `messages` | `(conversationId, createdAt)` | Cursor-paginated history in creation order |
| `escalations` | `(instructorId, status)`, `(status, expiresAt)` | Instructor's open-escalation inbox; sweep job's expiry scan |
| `knowledge_chunks` | `lessonId`, `(sourceType, sourceId)`, HNSW on `embedding` | Scoping retrieval to a lesson/course; the actual vector similarity search |
| `notifications` | `(userId, isRead)`, `(userId, createdAt)` | Unread badge count; cursor-paginated feed |
| `purchases` | `studentId`, `courseId`, `status` | Purchase history; refund-window checks |

## 3. Migration Notes — Things Prisma Cannot Express Declaratively

These require hand-written SQL in the migration files generated by `prisma migrate dev`. **Do not attempt to force these into `schema.prisma` syntax — add the raw SQL directly to the generated migration's `.sql` file.**

1. **pgvector HNSW index.** After the `knowledge_chunks` table is created, add:
   ```sql
   CREATE INDEX knowledge_chunks_embedding_hnsw_idx
     ON knowledge_chunks
     USING hnsw (embedding halfvec_cosine_ops);
   ```
   HNSW is chosen over IVFFlat because it has better recall/query-speed tradeoffs for our scale and doesn't require a training/list-count tuning step. Operator class is `halfvec_cosine_ops`, matching the column's `halfvec(3072)` type (see §1 — plain `vector` only indexes up to 2000 dimensions, and the embedding model is 3072-dimensional).

2. **Postgres full-text search trigger.** `courses.searchVector` is declared `Unsupported("tsvector")` in the schema — Prisma cannot write to it directly. Add a trigger to keep it in sync:
   ```sql
   CREATE FUNCTION courses_search_vector_update() RETURNS trigger AS $$
   BEGIN
     NEW."searchVector" :=
       setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
       setweight(to_tsvector('english', coalesce(NEW.subtitle, '')), 'B') ||
       setweight(to_tsvector('english', coalesce(NEW.description, '')), 'C');
     RETURN NEW;
   END;
   $$ LANGUAGE plpgsql;

   CREATE TRIGGER courses_search_vector_trigger
     BEFORE INSERT OR UPDATE ON courses
     FOR EACH ROW EXECUTE FUNCTION courses_search_vector_update();
   ```

3. **`extendedIndexes` preview feature caveat.** `@@index([searchVector], type: Gin)` in the schema requires Prisma's `extendedIndexes` preview feature on Prisma versions prior to ~4.5, where it went GA. Pin the Prisma version in `package.json` before running the first migration and add the preview feature flag if the pinned version predates GA status — check `npx prisma -v` output against Prisma's changelog rather than assuming.

   **Resolved during Phase 0**: pinned to Prisma `6.19.3` (not the current `7.x` line). Prisma 7 removed the classic `datasource { url = env("DATABASE_URL") }` syntax this schema (and this whole document) uses, replacing it with a `prisma.config.ts` + driver-adapter model — a materially different configuration approach the docs don't describe. `6.19.3` is the latest release still supporting the documented syntax as-is, including `postgresqlExtensions` as a preview feature exactly as declared in `schema.prisma`. Revisit the Prisma 7 migration as a deliberate, separate decision later if desired — don't let a routine `pnpm update` silently pull it in (`package.json` pins `prisma`/`@prisma/client` to `6.19.3` without a caret-driven major bump).

4. **Query access patterns for the two raw-SQL cases** — both MUST go through Prisma's parameterized `$queryRaw` tagged template, never `$queryRawUnsafe` or string concatenation:
   ```ts
   // pgvector similarity search — cast to ::halfvec, matching the column type
   await prisma.$queryRaw`
     SELECT id, "chunkText", 1 - (embedding <=> ${queryEmbedding}::halfvec) AS similarity
     FROM knowledge_chunks
     WHERE "lessonId" IN (${Prisma.join(lessonIds)})
     ORDER BY embedding <=> ${queryEmbedding}::halfvec
     LIMIT ${topK}
   `;

   // Postgres full-text search — explicit column list, NOT `SELECT *`:
   // discovered during Phase 4 (`courses`) implementation that Prisma's query
   // engine cannot deserialize `searchVector` even when merely present in a
   // $queryRaw result row (it's declared `Unsupported("tsvector")` above),
   // raising `P2010`. Every real Course column must be named explicitly.
   await prisma.$queryRaw`
     SELECT id, title, slug, /* ...other Course columns... */ "priceCents"
     FROM courses
     WHERE "searchVector" @@ plainto_tsquery('english', ${query})
       AND status = 'PUBLISHED'
     ORDER BY ts_rank("searchVector", plainto_tsquery('english', ${query})) DESC
   `;
   ```

## 4. Full Schema

```prisma
// ============================================================================
// SEEKAAT — Prisma Schema
// Single-tenant public marketplace learning platform w/ AI tutoring (RAG)
// ============================================================================

generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions"]
}

datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [pgvector(map: "vector"), pg_trgm]
}

// ============================================================================
// ENUMS
// ============================================================================

enum Role {
  STUDENT
  INSTRUCTOR
  ADMIN
}

enum InstructorApprovalStatus {
  PENDING
  APPROVED
  REJECTED
}

enum OAuthProvider {
  GOOGLE
}

enum CourseStatus {
  DRAFT
  IN_REVIEW
  PUBLISHED
  ARCHIVED
}

enum CourseLevel {
  BEGINNER
  INTERMEDIATE
  ADVANCED
}

enum AssetType {
  VIDEO
  PDF
  TEXT
}

enum AssetStatus {
  PENDING
  PROCESSING
  READY
  FAILED
}

enum TranscodeJobStatus {
  QUEUED
  RUNNING
  COMPLETED
  FAILED
}

enum PurchaseStatus {
  PENDING
  COMPLETED
  FAILED
  REFUNDED
}

enum RefundStatus {
  REQUESTED
  APPROVED
  REJECTED
  PROCESSED
}

enum ConversationStatus {
  ACTIVE
  ESCALATED
  CLOSED
}

enum MessageRole {
  USER
  ASSISTANT
  INSTRUCTOR
}

enum EscalationStatus {
  OPEN
  ANSWERED
  EXPIRED
}

enum KnowledgeSourceType {
  LESSON_CONTENT
  INSTRUCTOR_ANSWER
}

enum NotificationChannel {
  EMAIL
  IN_APP
  WEBSOCKET
}

enum NotificationType {
  INSTRUCTOR_APPROVAL_DECISION
  COURSE_PUBLISHED
  ENROLLMENT_CONFIRMED
  PURCHASE_RECEIPT
  REFUND_PROCESSED
  AI_ESCALATION_CREATED
  AI_ESCALATION_ANSWERED
  AI_ESCALATION_EXPIRED
  CERTIFICATE_ISSUED
  REVIEW_RECEIVED
}

enum AuditAction {
  USER_SUSPENDED
  USER_REINSTATED
  INSTRUCTOR_APPROVED
  INSTRUCTOR_REJECTED
  COURSE_APPROVED
  COURSE_REJECTED
  COURSE_ARCHIVED
  REVIEW_REMOVED
  REFUND_APPROVED
  REFUND_REJECTED
}

// ============================================================================
// IDENTITY & ACCESS
// ============================================================================

model User {
  id                String    @id @default(uuid())
  email             String    @unique
  passwordHash      String? // nullable: OAuth-only accounts have no password until they set one
  firstName         String
  lastName          String
  avatarUrl         String?
  role              Role      @default(STUDENT)
  isEmailVerified   Boolean   @default(false)
  isSuspended       Boolean   @default(false)
  lastLoginAt       DateTime?
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  deletedAt         DateTime?

  instructorProfile InstructorProfile?
  oauthAccounts     OAuthAccount[]
  refreshTokens     RefreshToken[]
  emailVerifications EmailVerificationToken[]
  passwordResets    PasswordResetToken[]

  coursesTaught     Course[]           @relation("InstructorCourses")
  enrollments       Enrollment[]
  purchases         Purchase[]
  reviews           Review[]
  conversations     Conversation[]
  notifications     Notification[]
  auditLogsAsActor  AuditLog[]         @relation("AuditActor")
  // NOTE: no `auditLogsAsTarget` relation field here — AuditLog.targetId/targetType
  // is an intentionally polymorphic reference (User | Course | Review | Refund),
  // not a Prisma-level FK relation. Do not add a named relation for it.

  @@index([role])
  @@index([email])
  @@map("users")
}

model InstructorProfile {
  id                String                   @id @default(uuid())
  userId            String                   @unique
  user              User                     @relation(fields: [userId], references: [id], onDelete: Cascade)
  bio               String?
  headline          String?
  credentialDocUrl  String? // S3 key for uploaded credentials/ID
  status            InstructorApprovalStatus @default(PENDING)
  reviewedByAdminId String?
  reviewedAt        DateTime?
  rejectionReason   String?
  createdAt         DateTime                 @default(now())
  updatedAt         DateTime                 @updatedAt

  @@index([status])
  @@map("instructor_profiles")
}

model OAuthAccount {
  id                String        @id @default(uuid())
  userId            String
  user              User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  provider          OAuthProvider
  providerAccountId String
  createdAt         DateTime      @default(now())

  @@unique([provider, providerAccountId])
  @@index([userId])
  @@map("oauth_accounts")
}

// One row per device/session. `familyId` groups a rotation chain so token-reuse
// detection can revoke the entire family if a rotated-out token is replayed.
model RefreshToken {
  id          String    @id @default(uuid())
  userId      String
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash   String    @unique
  familyId    String
  deviceLabel String? // parsed User-Agent, e.g. "Chrome on macOS"
  ipAddress   String?
  isRevoked   Boolean   @default(false)
  expiresAt   DateTime
  createdAt   DateTime  @default(now())
  revokedAt   DateTime?

  @@index([userId])
  @@index([familyId])
  @@map("refresh_tokens")
}

model EmailVerificationToken {
  id        String   @id @default(uuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash String   @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime @default(now())

  @@index([userId])
  @@map("email_verification_tokens")
}

model PasswordResetToken {
  id        String    @id @default(uuid())
  userId    String
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash String    @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime  @default(now())

  @@index([userId])
  @@map("password_reset_tokens")
}

// ============================================================================
// CATALOG
// ============================================================================

model Category {
  id          String   @id @default(uuid())
  name        String   @unique
  slug        String   @unique
  description String?
  createdAt   DateTime @default(now())

  courses     Course[]

  @@map("categories")
}

model Course {
  id             String       @id @default(uuid())
  title          String
  slug           String       @unique
  subtitle       String?
  description    String
  thumbnailUrl   String?
  priceCents     Int // USD cents; 0 = free course
  level          CourseLevel  @default(BEGINNER)
  status         CourseStatus @default(DRAFT)
  categoryId     String
  category       Category     @relation(fields: [categoryId], references: [id])
  instructorId   String
  instructor     User         @relation("InstructorCourses", fields: [instructorId], references: [id])

  submittedAt    DateTime?
  reviewedAt     DateTime?
  reviewedByAdminId String?
  rejectionReason String?
  publishedAt    DateTime?
  archivedAt     DateTime?

  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt
  deletedAt      DateTime?

  sections       Section[]
  enrollments    Enrollment[]
  purchases      Purchase[]
  reviews        Review[]
  conversations  Conversation[]

  // Postgres full-text search vector, maintained via trigger (see migration notes)
  searchVector   Unsupported("tsvector")?

  @@index([status])
  @@index([categoryId])
  @@index([instructorId])
  @@index([searchVector], type: Gin)
  @@map("courses")
}

model Section {
  id        String   @id @default(uuid())
  courseId  String
  course    Course   @relation(fields: [courseId], references: [id], onDelete: Cascade)
  title     String
  order     Int
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  lessons   Lesson[]

  @@index([courseId, order])
  @@map("sections")
}

model Lesson {
  id           String    @id @default(uuid())
  sectionId    String
  section      Section   @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  title        String
  order        Int
  // Markdown/text body authored directly (in addition to / instead of video+pdf assets)
  textContent  String?
  // Hash of (textContent + associated asset transcripts). Changing it triggers re-embedding.
  contentHash  String?
  durationSec  Int? // for video lessons, populated after transcode
  isPreview    Boolean   @default(false) // free preview lesson, viewable pre-enrollment
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  assets       Asset[]
  progress     Progress[]
  knowledgeChunks KnowledgeChunk[]

  @@index([sectionId, order])
  @@map("lessons")
}

// ============================================================================
// LEARNING
// ============================================================================

model Enrollment {
  id           String    @id @default(uuid())
  studentId    String
  student      User      @relation(fields: [studentId], references: [id])
  courseId     String
  course       Course    @relation(fields: [courseId], references: [id])
  purchaseId   String    @unique
  purchase     Purchase  @relation(fields: [purchaseId], references: [id])
  enrolledAt   DateTime  @default(now())
  completedAt  DateTime? // set when 100% of lessons complete

  progress     Progress[]
  bookmarks    Bookmark[]
  notes        Note[]
  certificate  Certificate?

  @@unique([studentId, courseId])
  @@index([studentId])
  @@index([courseId])
  @@map("enrollments")
}

model Progress {
  id           String     @id @default(uuid())
  enrollmentId String
  enrollment   Enrollment @relation(fields: [enrollmentId], references: [id], onDelete: Cascade)
  lessonId     String
  lesson       Lesson     @relation(fields: [lessonId], references: [id])
  isCompleted  Boolean    @default(false)
  lastPositionSec Int?    // resume-playback position for video lessons
  completedAt  DateTime?
  updatedAt    DateTime   @updatedAt

  @@unique([enrollmentId, lessonId])
  @@index([enrollmentId])
  @@map("progress")
}

model Bookmark {
  id           String     @id @default(uuid())
  enrollmentId String
  enrollment   Enrollment @relation(fields: [enrollmentId], references: [id], onDelete: Cascade)
  lessonId     String
  timestampSec Int? // optional: bookmark a specific point in a video
  note         String?
  createdAt    DateTime   @default(now())

  @@index([enrollmentId])
  @@map("bookmarks")
}

model Note {
  id           String     @id @default(uuid())
  enrollmentId String
  enrollment   Enrollment @relation(fields: [enrollmentId], references: [id], onDelete: Cascade)
  lessonId     String
  content      String
  timestampSec Int?
  createdAt    DateTime   @default(now())
  updatedAt    DateTime   @updatedAt

  @@index([enrollmentId, lessonId])
  @@map("notes")
}

model Review {
  id        String    @id @default(uuid())
  courseId  String
  course    Course    @relation(fields: [courseId], references: [id])
  studentId String
  student   User      @relation(fields: [studentId], references: [id])
  rating    Int // 1..5, validated at application layer
  comment   String?
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  deletedAt DateTime?

  @@unique([courseId, studentId])
  @@index([courseId])
  @@map("reviews")
}

model Certificate {
  id               String     @id @default(uuid())
  enrollmentId     String     @unique
  enrollment       Enrollment @relation(fields: [enrollmentId], references: [id])
  verificationCode String     @unique // nanoid, public, unguessable
  pdfUrl           String
  issuedAt         DateTime   @default(now())

  @@map("certificates")
}

// ============================================================================
// COMMERCE
// ============================================================================

model Purchase {
  id                    String         @id @default(uuid())
  studentId             String
  student               User           @relation(fields: [studentId], references: [id])
  courseId              String
  course                Course         @relation(fields: [courseId], references: [id])
  amountCents           Int
  currency              String         @default("usd")
  status                PurchaseStatus @default(PENDING)
  stripePaymentIntentId String?        @unique
  stripeCheckoutSessionId String?      @unique
  createdAt             DateTime       @default(now())
  updatedAt             DateTime       @updatedAt

  enrollment            Enrollment?
  refund                Refund?

  @@index([studentId])
  @@index([courseId])
  @@index([status])
  @@map("purchases")
}

model Refund {
  id            String       @id @default(uuid())
  purchaseId    String       @unique
  purchase      Purchase     @relation(fields: [purchaseId], references: [id])
  reason        String?
  status        RefundStatus @default(REQUESTED)
  stripeRefundId String?     @unique
  requestedAt   DateTime     @default(now())
  processedAt   DateTime?
  reviewedByAdminId String?

  @@index([status])
  @@map("refunds")
}

// ============================================================================
// AI TUTORING (RAG)
// ============================================================================

// One persistent thread per (student, course) — per Phase 1 confirmation.
model Conversation {
  id        String             @id @default(uuid())
  studentId String
  student   User               @relation(fields: [studentId], references: [id])
  courseId  String
  course    Course             @relation(fields: [courseId], references: [id])
  status    ConversationStatus @default(ACTIVE)
  createdAt DateTime           @default(now())
  updatedAt DateTime           @updatedAt

  messages  Message[]

  @@unique([studentId, courseId])
  @@index([studentId])
  @@map("conversations")
}

model Message {
  id             String       @id @default(uuid())
  conversationId String
  conversation   Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  role           MessageRole
  content        String
  lessonId       String? // which lesson the student was viewing when asking (context anchor)
  // AI-only fields:
  confidenceScore Decimal?    @db.Decimal(3, 1) // 0.0 - 10.0
  retrievedChunkIds String[]  @default([]) // KnowledgeChunk ids used for this answer, for traceability
  createdAt      DateTime     @default(now())

  escalation     Escalation?

  @@index([conversationId, createdAt])
  @@map("messages")
}

model Escalation {
  id                String           @id @default(uuid())
  messageId         String           @unique
  message           Message          @relation(fields: [messageId], references: [id])
  courseId          String
  instructorId      String // denormalized from course.instructorId at creation time for fast lookup/notification
  status            EscalationStatus @default(OPEN)
  instructorAnswer  String?
  answeredAt        DateTime?
  expiresAt         DateTime // createdAt + 7 days
  createdAt         DateTime         @default(now())

  @@index([instructorId, status])
  @@index([status, expiresAt]) // for the sweep job finding expired escalations
  @@map("escalations")
}

// pgvector store. embedding dimensionality = 3072 (text-embedding-3-large).
model KnowledgeChunk {
  id          String              @id @default(uuid())
  lessonId    String
  lesson      Lesson              @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  sourceType  KnowledgeSourceType
  sourceId    String // Lesson.id (content chunk) or Escalation.id (accepted instructor answer)
  chunkText   String
  chunkIndex  Int // ordering within the source document
  // Stored as halfvec, not vector: pgvector's HNSW index caps out at 2000 dims
  // for `vector` but supports up to 4000 for `halfvec` (half-precision floats) —
  // 3072 dims only fits an indexable column as halfvec. See §1 above.
  embedding   Unsupported("halfvec(3072)")?
  createdAt   DateTime            @default(now())

  @@index([lessonId])
  @@index([sourceType, sourceId])
  @@map("knowledge_chunks")
  // HNSW index on `embedding` created via raw SQL migration (Prisma can't express
  // vector index operator classes declaratively yet) — see migration notes below.
}

// ============================================================================
// MEDIA
// ============================================================================

model Asset {
  id           String        @id @default(uuid())
  lessonId     String
  lesson       Lesson        @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  type         AssetType
  status       AssetStatus   @default(PENDING)
  originalKey  String // raw S3 key, pre-processing
  processedKey String? // final S3 key (HLS manifest prefix for video, sanitized PDF, etc.)
  transcriptText String?     // extracted/transcribed text — feeds embedding pipeline
  mimeType     String
  sizeBytes    Int
  createdAt    DateTime      @default(now())
  updatedAt    DateTime      @updatedAt

  transcodeJob TranscodeJob?

  @@index([lessonId])
  @@map("assets")
}

model TranscodeJob {
  id          String              @id @default(uuid())
  assetId     String              @unique
  asset       Asset               @relation(fields: [assetId], references: [id], onDelete: Cascade)
  status      TranscodeJobStatus  @default(QUEUED)
  attempts    Int                 @default(0)
  errorMessage String?
  startedAt   DateTime?
  completedAt DateTime?
  createdAt   DateTime            @default(now())

  @@index([status])
  @@map("transcode_jobs")
}

// ============================================================================
// NOTIFICATIONS
// ============================================================================

model Notification {
  id        String              @id @default(uuid())
  userId    String
  user      User                @relation(fields: [userId], references: [id], onDelete: Cascade)
  type      NotificationType
  channel   NotificationChannel
  title     String
  body      String
  metadata  Json? // e.g. { courseId, escalationId } for client-side deep linking
  isRead    Boolean             @default(false)
  readAt    DateTime?
  createdAt DateTime            @default(now())

  @@index([userId, isRead])
  @@index([userId, createdAt])
  @@map("notifications")
}

// ============================================================================
// AUDIT LOG
// ============================================================================

model AuditLog {
  id         String      @id @default(uuid())
  action     AuditAction
  actorId    String // admin who performed the action
  actor      User        @relation("AuditActor", fields: [actorId], references: [id])
  targetId   String? // affected user/course/review id, polymorphic — no FK constraint
  targetType String? // "User" | "Course" | "Review" | "Refund"
  metadata   Json?
  createdAt  DateTime    @default(now())

  @@index([actorId])
  @@index([targetType, targetId])
  @@map("audit_logs")
}
```