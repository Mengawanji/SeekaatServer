import { Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { KnowledgeSourceType } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import {
  ESCALATION_ANSWERED_QUEUE,
  ESCALATION_ANSWERED_RETRY_ROUTING_KEY,
  ESCALATION_ANSWERED_ROUTING_KEY,
  EVENTS_EXCHANGE,
} from '../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../queues/producers/event-publisher.service';
import { DomainEvent } from '../../queues/producers/domain-event.interface';
import { EmbeddingPipelineService } from './embedding-pipeline.service';

/**
 * Consumer-side payload shape for `EscalationAnsweredEvent` (see
 * `LessonContentUpdatedPayload`'s doc comment for why this is a standalone
 * interface). `lessonId` is nullable — see `EscalationAnsweredEvent`'s own
 * doc comment in `chat` for why a `null` here means "skip re-embedding,
 * nothing else."
 */
export interface EscalationAnsweredPayload {
  escalationId: string;
  messageId: string;
  courseId: string;
  studentId: string;
  instructorAnswer: string;
  lessonId: string | null;
  attempt?: number;
}

@Injectable()
export class EscalationAnsweredConsumer {
  private readonly logger = new Logger(EscalationAnsweredConsumer.name);

  constructor(
    private readonly embeddingPipeline: EmbeddingPipelineService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: ESCALATION_ANSWERED_ROUTING_KEY,
    queue: ESCALATION_ANSWERED_QUEUE,
  })
  async handleEscalationAnswered(
    payload: EscalationAnsweredPayload,
  ): Promise<void> {
    if (!payload.lessonId) {
      this.logger.debug(
        `Skipping re-embed for escalation ${payload.escalationId}: no lesson context`,
      );
      return;
    }

    try {
      await this.embeddingPipeline.embed(
        payload.lessonId,
        KnowledgeSourceType.INSTRUCTOR_ANSWER,
        payload.escalationId,
        payload.instructorAnswer,
      );
      this.logger.log(
        `Embedded instructor answer for escalation ${payload.escalationId}`,
      );
    } catch (error) {
      await this.handleFailure(payload, error);
    }
  }

  private async handleFailure(
    payload: EscalationAnsweredPayload,
    error: unknown,
  ): Promise<void> {
    const attempt = payload.attempt ?? 1;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(
      `Embedding attempt ${attempt} failed for escalation ${payload.escalationId}: ${message}`,
    );

    const { maxAttempts, retryBaseDelayMs } = this.appConfig.embedding;
    if (attempt >= maxAttempts) {
      const deadLetterEvent: DomainEvent & EscalationAnsweredPayload = {
        routingKey: ESCALATION_ANSWERED_ROUTING_KEY,
        ...payload,
      };
      await this.eventPublisher.publishToDeadLetter(deadLetterEvent);
      return;
    }

    const delayMs = retryBaseDelayMs * 2 ** (attempt - 1);
    const retryEvent: DomainEvent & EscalationAnsweredPayload = {
      routingKey: ESCALATION_ANSWERED_RETRY_ROUTING_KEY,
      ...payload,
      attempt: attempt + 1,
    };
    await this.eventPublisher.publishWithDelay(
      retryEvent,
      delayMs,
      ESCALATION_ANSWERED_RETRY_ROUTING_KEY,
    );
  }
}
