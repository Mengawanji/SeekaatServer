/**
 * Top-level exchange topology shared across the event table in
 * dependency-graph.md. Each consuming module declares its own queue +
 * binding against EVENTS_EXCHANGE when it's built (e.g. `students` binds a
 * queue for `PurchaseCompletedEvent`) — this file only owns the exchanges
 * and the shared dead-letter queue, not per-event queues.
 */
export const EVENTS_EXCHANGE = 'seekaat.events';
export const EVENTS_DEAD_LETTER_EXCHANGE = 'seekaat.events.dlx';
export const EVENTS_DEAD_LETTER_QUEUE = 'seekaat.events.dlq';

/**
 * Bounded exponential-backoff retry for `uploads`' transcode work queue
 * (architecture.md §7: "RabbitMQ consumers ... use bounded retry with
 * exponential backoff; after max attempts, message routes to a dead-letter
 * queue"). `TRANSCODE_RETRY_QUEUE` has no consumer of its own — messages are
 * republished there with a per-message `expiration` (the backoff delay) and
 * a `x-dead-letter-*` argument pointing back at `TRANSCODE_ROUTING_KEY`, so
 * they fall back onto the main transcode queue once the delay elapses. This
 * is the standard TTL+DLX "delay queue" pattern, used in place of the
 * RabbitMQ delayed-message-exchange plugin (not installed on the community
 * image). The main queue itself is declared locally by the transcode
 * consumer (`jobs/transcode-worker/`), which owns the actual handler.
 */
export const TRANSCODE_ROUTING_KEY = 'asset.transcode.requested';
export const TRANSCODE_QUEUE = 'seekaat.uploads.transcode';
export const TRANSCODE_RETRY_ROUTING_KEY = 'asset.transcode.retry';
export const TRANSCODE_RETRY_QUEUE = 'seekaat.uploads.transcode.retry';

/**
 * Consumed by `students` (Phase 7) to create an `Enrollment` linked to the
 * completed `Purchase` (dependency-graph.md's event table). Stubbed ahead of
 * the real producer: `payments` (Phase 8) doesn't exist yet, so no module
 * publishes this routing key today — implementation-plan.md's Phase 7 note
 * explicitly calls for stubbing the contract now and wiring the real
 * producer later. A plain `@RabbitSubscribe({ queue: ... })` (no bounded
 * retry/DLQ machinery, unlike transcode) is sufficient here: the handler is
 * a single idempotent DB write (guarded by `Enrollment.purchaseId`'s unique
 * constraint), not a multi-step external-I/O pipeline prone to transient
 * failure.
 */
export const PURCHASE_COMPLETED_ROUTING_KEY = 'purchase.completed';
export const PURCHASE_COMPLETED_QUEUE = 'seekaat.students.purchase-completed';

/**
 * Consumed by `ai` (Phase 10, `jobs/embedding-worker/` — a separate worker
 * process, coding-standards.md §10, same as transcode) to re-chunk/re-embed
 * a single lesson's `KnowledgeChunk` rows. Bounded retry mirrors
 * `TRANSCODE_*_ROUTING_KEY`/`_QUEUE` exactly: the embedding call to OpenAI
 * is external I/O prone to transient failure, so it needs the same
 * TTL+DLX delay-queue treatment, not the plain `@RabbitSubscribe` used for
 * `PURCHASE_COMPLETED_ROUTING_KEY`'s single idempotent DB write above.
 * Previously an inline `routingKey` literal on `LessonContentUpdatedEvent`
 * itself (no consumer existed) — migrated to this shared constant now that
 * `ai` is the real consumer, matching `PURCHASE_COMPLETED_ROUTING_KEY`'s
 * same migration when `payments` (its publisher) was built.
 */
export const LESSON_CONTENT_UPDATED_ROUTING_KEY = 'lesson.content.updated';
export const LESSON_CONTENT_UPDATED_QUEUE = 'seekaat.ai.lesson-content-updated';
export const LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY =
  'lesson.content.updated.retry';
export const LESSON_CONTENT_UPDATED_RETRY_QUEUE =
  'seekaat.ai.lesson-content-updated.retry';

/**
 * Consumed by `ai` to embed an instructor's escalation answer into the
 * course's knowledge base (`KnowledgeSourceType.INSTRUCTOR_ANSWER`).
 * Migrated from an inline literal on `EscalationAnsweredEvent`, same
 * reasoning as above.
 */
export const ESCALATION_ANSWERED_ROUTING_KEY = 'escalation.answered';
export const ESCALATION_ANSWERED_QUEUE = 'seekaat.ai.escalation-answered';
export const ESCALATION_ANSWERED_RETRY_ROUTING_KEY =
  'escalation.answered.retry';
export const ESCALATION_ANSWERED_RETRY_QUEUE =
  'seekaat.ai.escalation-answered.retry';

/**
 * Consumed by `ai` to bulk-embed every lesson in a course the first time it
 * is published (`decision: 'APPROVED'`; `'REJECTED'` is a no-op for this
 * consumer). Migrated from an inline literal on `CoursePublishDecidedEvent`,
 * same reasoning as above. `notifications` (Phase 11) will bind its own
 * separate queue against the same routing key — topic exchanges fan out to
 * every bound queue, so both consumers coexist without conflict.
 */
export const COURSE_PUBLISH_DECIDED_ROUTING_KEY = 'course.publish.decided';
export const COURSE_PUBLISH_DECIDED_QUEUE = 'seekaat.ai.course-publish-decided';
export const COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY =
  'course.publish.decided.retry';
export const COURSE_PUBLISH_DECIDED_RETRY_QUEUE =
  'seekaat.ai.course-publish-decided.retry';

/**
 * `notifications` (Phase 11) binds its own separate queue against the two
 * routing keys above (`ESCALATION_ANSWERED_ROUTING_KEY`,
 * `COURSE_PUBLISH_DECIDED_ROUTING_KEY`) rather than reusing `ai`'s —
 * exactly the "notifications will bind its own separate queue against the
 * same routing key" note both events' doc comments already called out.
 * Each also gets its own retry delay-queue (same "one per consumer" reason
 * `LESSON_CONTENT_UPDATED_RETRY_QUEUE`'s doc comment gives — a queue's
 * `x-dead-letter-routing-key` is fixed per queue, and `notifications`' retry
 * cadence/attempt-count is independent of `ai`'s), both still dead-lettering
 * onto the exact same shared main routing key so the topic exchange fans
 * the redelivery back out to both consumers — a harmless, documented
 * redundancy since both sides are idempotent (`ai`'s `replaceForSource`,
 * `notifications`' deterministic notification id).
 */
export const ESCALATION_ANSWERED_NOTIFICATIONS_QUEUE =
  'seekaat.notifications.escalation-answered';
export const ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_ROUTING_KEY =
  'escalation.answered.notifications.retry';
export const ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_QUEUE =
  'seekaat.notifications.escalation-answered.retry';

export const COURSE_PUBLISH_DECIDED_NOTIFICATIONS_QUEUE =
  'seekaat.notifications.course-publish-decided';
export const COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_ROUTING_KEY =
  'course.publish.decided.notifications.retry';
export const COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_QUEUE =
  'seekaat.notifications.course-publish-decided.retry';

/**
 * Consumed by `notifications` (Phase 11) to notify the course's instructor
 * that a student question escalated. Migrated from an inline literal on
 * `EscalationCreatedEvent` (`chat`), same reasoning as
 * `LESSON_CONTENT_UPDATED_ROUTING_KEY`'s migration once its real consumer
 * existed.
 */
export const ESCALATION_CREATED_ROUTING_KEY = 'escalation.created';
export const ESCALATION_CREATED_QUEUE =
  'seekaat.notifications.escalation-created';
export const ESCALATION_CREATED_RETRY_ROUTING_KEY = 'escalation.created.retry';
export const ESCALATION_CREATED_RETRY_QUEUE =
  'seekaat.notifications.escalation-created.retry';

/**
 * Consumed by `notifications` to notify the student that their escalation
 * expired unanswered (`jobs/escalation-sweep`). Migrated from an inline
 * literal on `EscalationExpiredEvent` (`chat`), same reasoning as above.
 */
export const ESCALATION_EXPIRED_ROUTING_KEY = 'escalation.expired';
export const ESCALATION_EXPIRED_QUEUE =
  'seekaat.notifications.escalation-expired';
export const ESCALATION_EXPIRED_RETRY_ROUTING_KEY = 'escalation.expired.retry';
export const ESCALATION_EXPIRED_RETRY_QUEUE =
  'seekaat.notifications.escalation-expired.retry';

/**
 * Consumed by `notifications` to notify an instructor applicant of the
 * admin's approve/reject decision. Migrated from an inline literal on
 * `InstructorApprovalDecidedEvent` (`instructors`), same reasoning as above.
 */
export const INSTRUCTOR_APPROVAL_DECIDED_ROUTING_KEY =
  'instructor.approval.decided';
export const INSTRUCTOR_APPROVAL_DECIDED_QUEUE =
  'seekaat.notifications.instructor-approval-decided';
export const INSTRUCTOR_APPROVAL_DECIDED_RETRY_ROUTING_KEY =
  'instructor.approval.decided.retry';
export const INSTRUCTOR_APPROVAL_DECIDED_RETRY_QUEUE =
  'seekaat.notifications.instructor-approval-decided.retry';

/**
 * Consumed by `notifications` to notify a student of a refund approve/reject
 * decision. Migrated from an inline literal on `RefundDecidedEvent`
 * (`payments`), same reasoning as above.
 */
export const REFUND_DECIDED_ROUTING_KEY = 'refund.decided';
export const REFUND_DECIDED_QUEUE = 'seekaat.notifications.refund-decided';
export const REFUND_DECIDED_RETRY_ROUTING_KEY = 'refund.decided.retry';
export const REFUND_DECIDED_RETRY_QUEUE =
  'seekaat.notifications.refund-decided.retry';

/**
 * Consumed by `notifications` to notify a student that their certificate was
 * issued. Migrated from an inline literal on `EnrollmentCompletedEvent`
 * (`students`), same reasoning as above.
 */
export const ENROLLMENT_COMPLETED_ROUTING_KEY = 'enrollment.completed';
export const ENROLLMENT_COMPLETED_QUEUE =
  'seekaat.notifications.enrollment-completed';
export const ENROLLMENT_COMPLETED_RETRY_ROUTING_KEY =
  'enrollment.completed.retry';
export const ENROLLMENT_COMPLETED_RETRY_QUEUE =
  'seekaat.notifications.enrollment-completed.retry';
