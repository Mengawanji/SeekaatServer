import { Inject, Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { KnowledgeSourceType } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import {
  EVENTS_EXCHANGE,
  LESSON_CONTENT_UPDATED_QUEUE,
  LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY,
  LESSON_CONTENT_UPDATED_ROUTING_KEY,
} from '../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../queues/producers/event-publisher.service';
import { DomainEvent } from '../../queues/producers/domain-event.interface';
import {
  type ICourseLessonLookupRepository,
  COURSE_LESSON_LOOKUP_REPOSITORY,
} from '../../modules/ai/domain/repositories/course-lesson-lookup.repository.interface';
import { EmbeddingPipelineService } from './embedding-pipeline.service';

/**
 * Consumer-side payload shape for `LessonContentUpdatedEvent` — a plain
 * interface, not an import of `lessons`' actual event class, so
 * `jobs/embedding-worker/` stays structurally decoupled from `lessons`
 * even at the type level (dependency-graph.md: "ai has zero module deps").
 * `attempt` is this consumer's own bounded-retry counter, not part of the
 * original published event — absent on first delivery, incremented on each
 * republish (same TTL+DLX pattern as `TranscodeConsumer`, but tracked on
 * the payload itself since there's no `TranscodeJob`-style DB row here to
 * carry an attempts counter).
 */
export interface LessonContentUpdatedPayload {
  lessonId: string;
  courseId: string;
  attempt?: number;
}

@Injectable()
export class LessonContentConsumer {
  private readonly logger = new Logger(LessonContentConsumer.name);

  constructor(
    @Inject(COURSE_LESSON_LOOKUP_REPOSITORY)
    private readonly courseLessonLookup: ICourseLessonLookupRepository,
    private readonly embeddingPipeline: EmbeddingPipelineService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: LESSON_CONTENT_UPDATED_ROUTING_KEY,
    queue: LESSON_CONTENT_UPDATED_QUEUE,
  })
  async handleLessonContentUpdated(
    payload: LessonContentUpdatedPayload,
  ): Promise<void> {
    try {
      const lesson = await this.courseLessonLookup.findLessonContent(
        payload.lessonId,
      );
      if (!lesson) {
        // Lesson deleted since the event was published — nothing to embed.
        this.logger.debug(
          `Skipping re-embed: lesson ${payload.lessonId} no longer exists`,
        );
        return;
      }

      const fullText = [lesson.textContent ?? '', ...lesson.transcripts]
        .filter(Boolean)
        .join('\n\n');

      await this.embeddingPipeline.embed(
        lesson.id,
        KnowledgeSourceType.LESSON_CONTENT,
        lesson.id,
        fullText,
      );
      this.logger.log(`Re-embedded lesson ${lesson.id}`);
    } catch (error) {
      await this.handleFailure(payload, error);
    }
  }

  private async handleFailure(
    payload: LessonContentUpdatedPayload,
    error: unknown,
  ): Promise<void> {
    const attempt = payload.attempt ?? 1;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(
      `Embedding attempt ${attempt} failed for lesson ${payload.lessonId}: ${message}`,
    );

    const { maxAttempts, retryBaseDelayMs } = this.appConfig.embedding;
    if (attempt >= maxAttempts) {
      const deadLetterEvent: DomainEvent & LessonContentUpdatedPayload = {
        routingKey: LESSON_CONTENT_UPDATED_ROUTING_KEY,
        ...payload,
      };
      await this.eventPublisher.publishToDeadLetter(deadLetterEvent);
      return;
    }

    const delayMs = retryBaseDelayMs * 2 ** (attempt - 1);
    const retryEvent: DomainEvent & LessonContentUpdatedPayload = {
      routingKey: LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY,
      ...payload,
      attempt: attempt + 1,
    };
    await this.eventPublisher.publishWithDelay(
      retryEvent,
      delayMs,
      LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY,
    );
  }
}
