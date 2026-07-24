import { Logger } from '@nestjs/common';
import { AppConfigService } from '../../../../config/app-config.service';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

export interface RetryableConsumerPayload {
  attempt?: number;
}

/**
 * Shared bounded-backoff-then-DLQ failure handler for every one of this
 * module's seven event consumers — the exact same
 * attempt-counter/exponential-backoff/DLQ-after-max-attempts logic
 * `jobs/embedding-worker`'s `CoursePublishedConsumer`/
 * `EscalationAnsweredConsumer` each implement inline. Extracted here (rather
 * than duplicated inline seven times, unlike embedding-worker's two) because
 * seven near-identical copies of backoff math + DLQ routing is real
 * duplication risk (a typo in any one copy silently breaks that consumer's
 * retry/DLQ guarantee), not the "three similar lines" premature-abstraction
 * case coding-standards.md warns against.
 */
export async function retryOrDeadLetter<
  T extends RetryableConsumerPayload,
>(params: {
  payload: T;
  error: unknown;
  logger: Logger;
  eventLabel: string;
  eventPublisher: EventPublisherService;
  appConfig: AppConfigService;
  mainRoutingKey: string;
  retryRoutingKey: string;
}): Promise<void> {
  const {
    payload,
    error,
    logger,
    eventLabel,
    eventPublisher,
    appConfig,
    mainRoutingKey,
    retryRoutingKey,
  } = params;

  const attempt = payload.attempt ?? 1;
  const message = error instanceof Error ? error.message : String(error);
  logger.error(`${eventLabel} attempt ${attempt} failed: ${message}`);

  const { maxAttempts, retryBaseDelayMs } = appConfig.notifications;
  if (attempt >= maxAttempts) {
    const deadLetterEvent: DomainEvent & T = {
      routingKey: mainRoutingKey,
      ...payload,
    };
    await eventPublisher.publishToDeadLetter(deadLetterEvent);
    return;
  }

  const delayMs = retryBaseDelayMs * 2 ** (attempt - 1);
  const retryEvent: DomainEvent & T = {
    routingKey: retryRoutingKey,
    ...payload,
    attempt: attempt + 1,
  };
  await eventPublisher.publishWithDelay(retryEvent, delayMs, retryRoutingKey);
}
