import { Inject, Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { KnowledgeSourceType } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import {
  COURSE_PUBLISH_DECIDED_QUEUE,
  COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY,
  COURSE_PUBLISH_DECIDED_ROUTING_KEY,
  EVENTS_EXCHANGE,
} from '../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../queues/producers/event-publisher.service';
import { DomainEvent } from '../../queues/producers/domain-event.interface';
import {
  type ICourseLessonLookupRepository,
  COURSE_LESSON_LOOKUP_REPOSITORY,
} from '../../modules/ai/domain/repositories/course-lesson-lookup.repository.interface';
import { EmbeddingPipelineService } from './embedding-pipeline.service';

/**
 * Consumer-side payload shape for `CoursePublishDecidedEvent` (see
 * `LessonContentUpdatedPayload`'s doc comment for why this is a standalone
 * interface, not an import of `courses`' event class). Every `APPROVED`
 * decision is a genuine "first publish": `courses`' `submitForReview` only
 * allows `DRAFT → IN_REVIEW`, and rejection resets to `DRAFT` (never back to
 * `PUBLISHED`), so there is no re-review path for an already-published
 * course — `approve()` can only ever fire once per course, ever. `REJECTED`
 * is a no-op for this consumer.
 */
export interface CoursePublishDecidedPayload {
  courseId: string;
  instructorId: string;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
  attempt?: number;
}

@Injectable()
export class CoursePublishedConsumer {
  private readonly logger = new Logger(CoursePublishedConsumer.name);

  constructor(
    @Inject(COURSE_LESSON_LOOKUP_REPOSITORY)
    private readonly courseLessonLookup: ICourseLessonLookupRepository,
    private readonly embeddingPipeline: EmbeddingPipelineService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: COURSE_PUBLISH_DECIDED_ROUTING_KEY,
    queue: COURSE_PUBLISH_DECIDED_QUEUE,
  })
  async handleCoursePublishDecided(
    payload: CoursePublishDecidedPayload,
  ): Promise<void> {
    if (payload.decision !== 'APPROVED') {
      return;
    }

    try {
      const lessons = await this.courseLessonLookup.findLessonsContentByCourse(
        payload.courseId,
      );
      for (const lesson of lessons) {
        const fullText = [lesson.textContent ?? '', ...lesson.transcripts]
          .filter(Boolean)
          .join('\n\n');
        await this.embeddingPipeline.embed(
          lesson.id,
          KnowledgeSourceType.LESSON_CONTENT,
          lesson.id,
          fullText,
        );
      }
      this.logger.log(
        `Bulk-embedded ${lessons.length} lesson(s) for newly published course ${payload.courseId}`,
      );
    } catch (error) {
      await this.handleFailure(payload, error);
    }
  }

  private async handleFailure(
    payload: CoursePublishDecidedPayload,
    error: unknown,
  ): Promise<void> {
    const attempt = payload.attempt ?? 1;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(
      `Bulk-embed attempt ${attempt} failed for course ${payload.courseId}: ${message}`,
    );

    const { maxAttempts, retryBaseDelayMs } = this.appConfig.embedding;
    if (attempt >= maxAttempts) {
      const deadLetterEvent: DomainEvent & CoursePublishDecidedPayload = {
        routingKey: COURSE_PUBLISH_DECIDED_ROUTING_KEY,
        ...payload,
      };
      await this.eventPublisher.publishToDeadLetter(deadLetterEvent);
      return;
    }

    // `embed()`'s underlying `replaceForSource` fully replaces a lesson's
    // chunks in one atomic transaction, so redelivering the whole bulk job
    // (re-processing already-succeeded lessons too) is safe, just wasteful.
    const delayMs = retryBaseDelayMs * 2 ** (attempt - 1);
    const retryEvent: DomainEvent & CoursePublishDecidedPayload = {
      routingKey: COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY,
      ...payload,
      attempt: attempt + 1,
    };
    await this.eventPublisher.publishWithDelay(
      retryEvent,
      delayMs,
      COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY,
    );
  }
}
