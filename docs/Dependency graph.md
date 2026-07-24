# SEEKAAT — Module Dependency Graph

## Rule

Dependencies form a **DAG (Directed Acyclic Graph)**. A module may import another module's exported providers **only** in the direction shown below. Any cross-context side effect that would require a reverse-direction import must instead be implemented as a **domain event published to RabbitMQ**. This is not a style preference — it is what keeps `payments`, `students`, `chat`, and `ai` decoupled despite genuine business coupling between them.

## Direct Import Graph

```
auth ──────► users

instructors ─► users

courses ────► instructors, users

lessons ────► courses, uploads

students ───► courses, lessons

chat ───────► students, courses     (verify enrollment before allowing chat access)
chat ───────► ai                    (command bus call only, to generate an answer)

payments ───► courses, users

uploads ────► (no module deps — standalone, exports AssetService)

ai ─────────► (NO module deps — pure engine, subscribes to events only)

notifications ► (no module deps — subscribes to events only, imported by nothing)

admin ──────► users, instructors, courses, chat, payments
              (thin orchestration/composition layer — no owned persistence;
               reads those modules' tables directly via the shared Prisma
               client for the platform-wide reports endpoint, same as
               `instructors`' analytics repository — no actual NestJS module
               import, see the Phase 12 correction below)
```

Read `A ──► B` as "A imports/depends on B". Note `ai` and `notifications` have **zero** direct module dependencies — everything they need arrives as an event payload. This is intentional and must be preserved: if a future feature seems to require `ai` to import `lessons` or `chat` to import `ai`'s internals, stop and reconsider — route it through an event instead.

- **Resolved in Phase 6 (`uploads`) implementation**: the interim placement noted during Phase 5 has been resolved. `IAssetUrlSigner`/`CloudFrontAssetUrlSigner` now live in `uploads/infrastructure/external/cloudfront/` (relocated via `git mv`, no behavior change) and are exported from `UploadsModule`. `lessons ────► uploads` is now a real `imports: [UploadsModule]` dependency, matching the same "each module reads/derives what it needs directly, ahead of the module that will eventually own it" pattern already used for `instructors`' analytics (Phase 3) and `courses`' submit-for-review/review-eligibility checks (Phase 4).

## Event-Driven Edges (RabbitMQ)

These are NOT NestJS module imports. They are the mechanism by which bounded contexts stay decoupled while still reacting to each other.

| Event | Published by | Consumed by | Effect |
|---|---|---|---|
| `PurchaseCompletedEvent` | `payments` | `students` | Creates `Enrollment` linked to the `Purchase` |
| `EnrollmentCompletedEvent` | `students` (internal, on 100% progress) | `students` → `notifications` | Issues `Certificate`; notifies student |
| `LessonContentUpdatedEvent` | `lessons` | `ai` | Re-chunk + re-embed the lesson's `KnowledgeChunk` rows |
| `EscalationCreatedEvent` | `chat` | `notifications` | Notifies the course's instructor |
| `EscalationAnsweredEvent` | `chat` | `ai` → `notifications` | Embeds instructor answer into KB; notifies student |
| `EscalationExpiredEvent` | `chat` (via `jobs/escalation-sweep`) | `notifications` | Notifies student that no answer arrived within 7 days |
| `InstructorApprovalDecidedEvent` | `instructors` | `notifications` | Notifies applicant of approve/reject decision |
| `CoursePublishDecidedEvent` | `courses` | `notifications` → `ai` | Notifies instructor; on first publish, bulk-embeds all lessons |
| `RefundDecidedEvent` | `payments` | `notifications` | Notifies student of the approve/reject decision |

## Why This Shape

- **`ai` has zero module dependencies** so it can be tested, scaled, or even replaced (different LLM provider) in complete isolation from conversation/chat concerns.
- **`notifications` is a pure sink** — every other module can safely publish to it without creating a cycle, because it never publishes anything back or imports anything itself.
- **`admin` is the one module allowed to depend on many others**, because it is explicitly a thin composition root with no domain logic or owned persistence of its own — it delegates to existing application services and adds audit logging around the call. It must never grow its own business rules; if it starts to, that logic belongs in the owning module instead.
- **Correction found during Phase 3 (`instructors`) implementation**: this table originally attributed `InstructorApprovalDecidedEvent` to `admin`. Since `admin` (Phase 12) owns no persistence and only composes other modules' application services, the module actually holding the `InstructorProfile` state transition — `instructors` — is the one that publishes the event, in the same application-service call that performs the approve/reject write. `admin`'s future `AdminOrchestrationService` will call into `instructors`' existing approve/reject service rather than re-publish the event itself.
- **Same correction applied during Phase 4 (`courses`) implementation**: this table originally attributed `CoursePublishDecidedEvent` to `admin` too, for the identical reason — `courses` owns the `Course` state transition and publishes the event itself from its approve/reject service.
- **Same correction applied during Phase 8 (`payments`) implementation**: this table originally attributed `RefundDecidedEvent`'s publisher to `admin` *and* additionally listed `payments` as a consumer, implying the real Stripe refund call would run as a reaction to consuming the event. Since `payments` owns the `Refund`/`Purchase` state transition outright (and `admin` still owns no persistence), `payments`' own `PATCH /payments/refund-requests/:id/approve` handler executes the real Stripe refund call synchronously and publishes `RefundDecidedEvent` directly afterward — the same "owning module publishes, `admin` will later call into the existing service" shape as the two prior corrections above, not an event round-trip through `payments` itself.
- **`payments` never imports `students`** even though a completed purchase must create an enrollment — this is the clearest example of the event-driven boundary doing real decoupling work: Commerce and Learning are genuinely separate bounded contexts that only touch via `PurchaseCompletedEvent`.
- **Correction found during Phase 12 (`admin`) implementation**: the original plan described `AdminOrchestrationService` as wrapping all 5 already-built admin actions (user suspend/reinstate, instructor approve/reject, course approve/reject, refund approve/reject, review removal) behind one shared class, with `api-spec.md` describing their owning-module controllers as "delegating" to it. That can't be implemented literally: each action already lives end-to-end inside its owning module, atomically writing its `AuditLog` row in the same transaction as the state change (Phases 2/3/4/8) — routing `UsersController`/`InstructorsController`/`CoursesController`/`RefundRequestsController`/`ReviewsController` through `AdminOrchestrationService` would require those modules to import `AdminModule`, which is the reverse of this file's own `admin ──────► users, instructors, courses, chat, payments` direction and the Rule at the top of this document. Since there's no duplicated business logic across those 5 actions to consolidate and each already satisfies its atomicity requirement on its own, they're left exactly as built. `AdminOrchestrationService` composes the one capability that's genuinely new and genuinely cross-module: `GET /admin/reports/overview`. It reads `User`/`Course`/`Purchase`/`Escalation` directly through the shared Prisma client — the same "narrow purpose-built read, no actual module import" pattern `instructors`' `IInstructorAnalyticsRepository` (Phase 3) and `chat`/`payments`' `*LookupRepository`s already use for their own graph edges — so `admin` ends up with **zero** real NestJS module imports, same shape as `ai`/`notifications`.

## Build Order (derived directly from this graph)

Build in dependency order so no module ever references a stub:

```
auth → users → instructors → courses → lessons → uploads → students
     → payments → chat → ai → notifications → admin
```

See `implementation-plan.md` for the phase-by-phase breakdown including infra setup before the first feature module.