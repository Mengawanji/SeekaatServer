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
              (thin orchestration/composition layer — no owned persistence,
               calls into other modules' application services directly)
```

Read `A ──► B` as "A imports/depends on B". Note `ai` and `notifications` have **zero** direct module dependencies — everything they need arrives as an event payload. This is intentional and must be preserved: if a future feature seems to require `ai` to import `lessons` or `chat` to import `ai`'s internals, stop and reconsider — route it through an event instead.

- **Interim placement found during Phase 5 (`lessons`) implementation**: `lessons ────► uploads` is listed above because `GET /lessons/:id` needs CloudFront signed asset URLs, which `uploads` (Phase 6) is meant to own (it exports `AssetService`). Since `uploads` doesn't exist yet and the phases can't be reordered, the signing implementation (`IAssetUrlSigner`/`CloudFrontAssetUrlSigner`, using the AWS/CloudFront config scaffolded in Phase 0) was built directly inside `lessons/infrastructure/external/cloudfront/` instead, with no literal `imports: [UploadsModule]`. When `uploads` is built, this signer should be relocated there and exported, with `lessons` switched to depending on it for real — matching the same "each module reads/derives what it needs directly, ahead of the module that will eventually own it" pattern already used for `instructors`' analytics (Phase 3) and `courses`' submit-for-review/review-eligibility checks (Phase 4).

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
| `RefundDecidedEvent` | `admin` | `payments` → `notifications` | Executes the Stripe refund call; notifies student |

## Why This Shape

- **`ai` has zero module dependencies** so it can be tested, scaled, or even replaced (different LLM provider) in complete isolation from conversation/chat concerns.
- **`notifications` is a pure sink** — every other module can safely publish to it without creating a cycle, because it never publishes anything back or imports anything itself.
- **`admin` is the one module allowed to depend on many others**, because it is explicitly a thin composition root with no domain logic or owned persistence of its own — it delegates to existing application services and adds audit logging around the call. It must never grow its own business rules; if it starts to, that logic belongs in the owning module instead.
- **Correction found during Phase 3 (`instructors`) implementation**: this table originally attributed `InstructorApprovalDecidedEvent` to `admin`. Since `admin` (Phase 12) owns no persistence and only composes other modules' application services, the module actually holding the `InstructorProfile` state transition — `instructors` — is the one that publishes the event, in the same application-service call that performs the approve/reject write. `admin`'s future `AdminOrchestrationService` will call into `instructors`' existing approve/reject service rather than re-publish the event itself.
- **Same correction applied during Phase 4 (`courses`) implementation**: this table originally attributed `CoursePublishDecidedEvent` to `admin` too, for the identical reason — `courses` owns the `Course` state transition and publishes the event itself from its approve/reject service.
- **`payments` never imports `students`** even though a completed purchase must create an enrollment — this is the clearest example of the event-driven boundary doing real decoupling work: Commerce and Learning are genuinely separate bounded contexts that only touch via `PurchaseCompletedEvent`.

## Build Order (derived directly from this graph)

Build in dependency order so no module ever references a stub:

```
auth → users → instructors → courses → lessons → uploads → students
     → payments → chat → ai → notifications → admin
```

See `implementation-plan.md` for the phase-by-phase breakdown including infra setup before the first feature module.