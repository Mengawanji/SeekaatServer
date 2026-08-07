# SEEKAAT — API Specification

All REST endpoints are versioned under `/api/v1`. This document is the contract — implementations must match these paths, methods, and auth requirements exactly. Any deviation found necessary during implementation must be reflected back into this file in the same PR.

## Conventions

**Auth legend**
- 🌐 Public, no token required
- 🔒 Any authenticated user
- 🔒🎓 INSTRUCTOR role, and the service layer MUST additionally verify resource ownership (the course/lesson belongs to the caller) — the guard only checks role, not ownership
- 🔒👑 ADMIN role only

**Pagination**
- `[offset]` — `?page=1&limit=20` query params, response envelope: `{ data: T[], meta: { page, limit, total, totalPages } }`
- `[cursor]` — `?cursor=<id>&limit=20` query params, response envelope: `{ data: T[], meta: { nextCursor: string | null } }`. Used for any list that grows unbounded and is read frequently: chat messages, notifications, bookmarks, notes, course reviews.

**Standard error envelope** (from the global exception filter)
```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "email must be a valid email address",
  "path": "/api/v1/auth/register",
  "timestamp": "2026-07-20T10:00:00.000Z",
  "correlationId": "..."
}
```

**Rate limiting tiers**
- Strict: `/auth/*`, `/chat` message-send (WebSocket) — aggressive per-IP and per-user limits
- Moderate: everything else, per-user

---

## `auth`

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/register` | 🌐 | Creates `User` (role=STUDENT by default), sends verification email |
| POST | `/auth/login` | 🌐 | Returns access token in body; sets refresh token as httpOnly cookie |
| POST | `/auth/refresh` | 🌐 | Reads refresh cookie, rotates token, issues new access token |
| POST | `/auth/logout` | 🔒 | Revokes current device's token family, clears cookie |
| POST | `/auth/logout-all` | 🔒 | Revokes all `RefreshToken` families for the user |
| GET | `/auth/google` | 🌐 | Redirects to Google OAuth consent screen |
| GET | `/auth/google/callback` | 🌐 | Auto-links to existing user by verified email, or creates new user; **implementation note**: since this is a browser redirect (not a fetch call) it cannot return a JSON body — it instead redirects to `${FRONTEND_URL}/auth/callback?code=<one-time code>` (code held in Redis, 60s TTL), and the frontend immediately calls `POST /auth/oauth/exchange` below to get the real tokens |
| POST | `/auth/oauth/exchange` | 🌐 | **Added during Phase 1 implementation, not in the original spec.** Body: `{ code }` — the one-time code from the `/auth/google/callback` redirect. Returns the same `{ accessToken, user }` shape as `/auth/login`, plus the refresh cookie. 401 if the code is invalid, expired, or already used |
| POST | `/auth/verify-email` | 🌐 | Body: `{ token }` |
| POST | `/auth/resend-verification` | 🌐 | Body: `{ email }` |
| POST | `/auth/forgot-password` | 🌐 | Body: `{ email }` |
| POST | `/auth/reset-password` | 🌐 | Body: `{ token, newPassword }` |

## `users`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/users/me` | 🔒 | |
| PATCH | `/users/me` | 🔒 | Profile fields only, not role/email |
| PATCH | `/users/me/password` | 🔒 | Requires current password |
| GET | `/users` `[offset]` | 🔒👑 | Filters: role, isSuspended, search |
| PATCH | `/users/:id/suspend` | 🔒👑 | Writes `AuditLog` (`USER_SUSPENDED`) |
| PATCH | `/users/:id/reinstate` | 🔒👑 | Writes `AuditLog` (`USER_REINSTATED`) |

## `instructors`

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/instructors/apply` | 🔒 | Student uploads credentials, creates `InstructorProfile(status=PENDING)` |
| GET | `/instructors/applications` `[offset]` | 🔒👑 | Filter by status |
| PATCH | `/instructors/applications/:id/approve` | 🔒👑 | Sets role=INSTRUCTOR, `AuditLog` (`INSTRUCTOR_APPROVED`), publishes `InstructorApprovalDecidedEvent` |
| PATCH | `/instructors/applications/:id/reject` | 🔒👑 | Body: `{ reason }`, `AuditLog` (`INSTRUCTOR_REJECTED`), publishes `InstructorApprovalDecidedEvent` |
| GET | `/instructors/me/analytics` | 🔒🎓 | Enrollment counts, completion rate, revenue, escalation volume — read model query |

## `courses` (includes Category, Section-parent, Review)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/categories` | 🌐 | |
| POST | `/categories` | 🔒👑 | |
| GET | `/courses` `[offset]` | 🌐 | Filters: `categoryId`, `level`, `minPrice`, `maxPrice`, `q` (Postgres FTS). Permission-guarded: `instructorId`, `mine` (instructor's own courses regardless of status), `status` — for unauthenticated/`STUDENT` callers and for an instructor targeting another instructor's `instructorId`, `status` is forced to `PUBLISHED` regardless of what's passed; an instructor may pass `mine=true` (or `instructorId=<own id>`) to see their own courses at any status; an admin may combine `instructorId`+`status` freely (used by the admin course review queue: `status=IN_REVIEW`, no `instructorId`, to see all pending courses across instructors) |
| GET | `/courses/:slug` | 🌐 | Only returns `PUBLISHED` courses unless caller is the owning instructor or admin |
| POST | `/courses` | 🔒🎓 | Creates `status=DRAFT` |
| PATCH | `/courses/:id` | 🔒🎓 | Ownership-checked; blocked once `IN_REVIEW` until reviewed |
| POST | `/courses/:id/submit-for-review` | 🔒🎓 | `DRAFT → IN_REVIEW`; requires ≥1 section with ≥1 lesson |
| PATCH | `/courses/:id/approve` | 🔒👑 | `IN_REVIEW → PUBLISHED`, `AuditLog` (`COURSE_APPROVED`), publishes `CoursePublishDecidedEvent` |
| PATCH | `/courses/:id/reject` | 🔒👑 | `IN_REVIEW → DRAFT`, body: `{ reason }`, `AuditLog` (`COURSE_REJECTED`), publishes `CoursePublishDecidedEvent` |
| PATCH | `/courses/:id/archive` | 🔒🎓 / 🔒👑 | `PUBLISHED → ARCHIVED` |
| GET | `/courses/:id/reviews` `[cursor]` | 🌐 | |
| POST | `/courses/:id/reviews` | 🔒 | Only if caller has a completed `Purchase`/active `Enrollment` for this course |
| DELETE | `/reviews/:id` | 🔒👑 | Soft delete, `AuditLog` (`REVIEW_REMOVED`) |

## `lessons` (includes Section CRUD, since sections are lesson containers)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/courses/:courseId/sections` | 🔒🎓 | |
| PATCH | `/sections/:id` | 🔒🎓 | |
| DELETE | `/sections/:id` | 🔒🎓 | Cascades to lessons |
| GET | `/courses/:courseId/curriculum` | 🌐 (`PUBLISHED` only) / 🔒🎓 (owner) / 🔒👑 | Full section/lesson tree; each lesson carries `locked` (unlocked if `isPreview`, or caller is enrolled/purchased/owner/admin). No `textContent`/`assets` — those still require `GET /lessons/:id`. Added for the frontend course player (no prior endpoint let an enrolled student discover a course's lesson list) |
| POST | `/sections/:id/lessons` | 🔒🎓 | |
| PATCH | `/lessons/:id` | 🔒🎓 | Content edits recompute `contentHash`, publish `LessonContentUpdatedEvent` on change |
| GET | `/lessons/:id` | 🔒 (enrolled) or 🌐 if `isPreview=true` | Returns signed CloudFront URLs for assets |
| DELETE | `/lessons/:id` | 🔒🎓 | |

## `students` (includes Enrollment, Progress, Bookmark, Note, Certificate)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/students/me/enrollments` `[offset]` | 🔒 | |
| GET | `/enrollments/:id/progress` | 🔒 | Ownership-checked |
| PATCH | `/enrollments/:id/lessons/:lessonId/progress` | 🔒 | Body: `{ isCompleted, lastPositionSec }`; if 100% of course lessons complete → `Certificate` issued |
| POST | `/enrollments/:id/bookmarks` | 🔒 | |
| GET | `/enrollments/:id/bookmarks` `[cursor]` | 🔒 | |
| POST | `/enrollments/:id/notes` | 🔒 | |
| GET | `/enrollments/:id/notes` `[cursor]` | 🔒 | |
| GET | `/certificates/verify/:code` | 🌐 | Public verification, no auth |
| GET | `/students/me/certificates` `[offset]` | 🔒 | **Pagination style added during Phase 7 implementation** — not specified in the original spec; `[offset]` was chosen to match its sibling `/students/me/enrollments`, and because coding-standards.md §3 requires every list endpoint to be bounded regardless |

## `uploads`

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/uploads/presigned-url` | 🔒🎓 | Body: `{ lessonId, type, mimeType, sizeBytes }`. Server validates size/type before issuing URL |
| POST | `/uploads/:assetId/complete` | 🔒🎓 | Client confirms upload finished; enqueues `TranscodeJob` if `type=VIDEO` |
| GET | `/uploads/:assetId/status` | 🔒🎓 | Polls `Asset.status` / `TranscodeJob.status` |

## `payments`

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/payments/checkout-session` | 🔒 | Body: `{ courseId }`, creates Stripe Checkout Session |
| POST | `/payments/webhooks/stripe` | 🌐 | Stripe-signature verified (not JWT). Idempotent on `stripePaymentIntentId` |
| GET | `/payments/me/purchases` `[offset]` | 🔒 | |
| POST | `/payments/:purchaseId/refund-request` | 🔒 | 422 if outside 7-day window from `Purchase.createdAt` |
| GET | `/payments/refund-requests` `[offset]` | 🔒👑 | |
| PATCH | `/payments/refund-requests/:id/approve` | 🔒👑 | Executes Stripe refund, `AuditLog` (`REFUND_APPROVED`) |
| PATCH | `/payments/refund-requests/:id/reject` | 🔒👑 | `AuditLog` (`REFUND_REJECTED`) |

## `chat` (REST for persistence/history, WebSocket for live interaction)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/courses/:id/conversation` | 🔒 | Gets-or-creates the persistent (student, course) thread |
| GET | `/conversations/:id/messages` `[cursor]` | 🔒 | |
| GET | `/instructors/me/escalations` `[offset]` | 🔒🎓 | Filter: `status` |
| POST | `/escalations/:id/answer` | 🔒🎓 | Sets `status=ANSWERED`, publishes `EscalationAnsweredEvent` |

**WebSocket namespace `/chat`** (Socket.IO, Redis adapter required)

| Direction | Event | Payload |
|---|---|---|
| Client → Server | `conversation:join` | `{ conversationId }` |
| Client → Server | `message:send` | `{ conversationId, lessonId, content }` (rate-limited, strict tier) |
| Server → Client | `conversation:joined` | `{ conversationId }` |
| Server → Client | `message:chunk` | `{ messageId, delta }` (streamed tokens) |
| Server → Client | `message:complete` | `{ messageId, confidenceScore }` |
| Server → Client | `escalation:created` | `{ escalationId }` |
| Server → Client | `escalation:answered` | `{ escalationId, instructorAnswer }` |

## `notifications`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/notifications` `[cursor]` | 🔒 | |
| PATCH | `/notifications/:id/read` | 🔒 | |
| PATCH | `/notifications/read-all` | 🔒 | |

**WebSocket namespace `/notifications`**: server-push only, event `notification:new` with payload `{ id, type, title, body, metadata }`.

## `admin` (thin orchestration — no new resources, composes the endpoints above)

Admin-only endpoints already listed under their owning module (`/users/:id/suspend`, `/instructors/applications/:id/approve`, `/courses/:id/approve`, `/payments/refund-requests/:id/approve`, `DELETE /reviews/:id`) are implemented in those modules' controllers, calling directly into that module's own application service — each already writes its `AuditLog` row atomically in the same transaction as the state change (Phases 2/3/4/8). **Corrected during Phase 12 implementation**: these are *not* rerouted through a shared `AdminOrchestrationService` — doing so would require the owning modules to import `AdminModule`, a reverse-direction import `dependency-graph.md`'s Rule forbids (see that file's Phase 12 correction note). `AdminOrchestrationService` composes the one endpoint below, the only genuinely cross-module admin capability. There is no separate `/admin/*` route prefix for the 5 actions above — admin capability there is expressed as elevated permissions on existing resource routes, not a parallel API surface; `/admin/reports/overview` below is the sole exception, a genuinely new resource with no other owning module.

Additional admin-only reporting endpoint:

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/admin/reports/overview` | 🔒👑 | Platform-wide KPIs: total users, active courses, revenue, open escalations |