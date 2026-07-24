import {
  EscalationAnsweredConsumer,
  EscalationAnsweredPayload,
} from '../escalation-answered.consumer';
import { EmbeddingPipelineService } from '../embedding-pipeline.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import {
  ESCALATION_ANSWERED_RETRY_ROUTING_KEY,
  ESCALATION_ANSWERED_ROUTING_KEY,
} from '../../../queues/config/rabbitmq.constants';

describe('EscalationAnsweredConsumer', () => {
  let consumer: EscalationAnsweredConsumer;
  let embeddingPipeline: jest.Mocked<EmbeddingPipelineService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const payload: EscalationAnsweredPayload = {
    escalationId: 'escalation-1',
    messageId: 'message-1',
    courseId: 'course-1',
    studentId: 'student-1',
    instructorAnswer: 'Here is the real answer.',
    lessonId: 'lesson-1',
  };

  beforeEach(() => {
    embeddingPipeline = {
      embed: jest.fn(),
    } as unknown as jest.Mocked<EmbeddingPipelineService>;
    eventPublisher = {
      publish: jest.fn(),
      publishWithDelay: jest.fn(),
      publishToDeadLetter: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;
    appConfig = {
      embedding: { maxAttempts: 3, retryBaseDelayMs: 2000 },
    } as unknown as AppConfigService;

    consumer = new EscalationAnsweredConsumer(
      embeddingPipeline,
      eventPublisher,
      appConfig,
    );
  });

  it('embeds the instructor answer as an INSTRUCTOR_ANSWER chunk attached to the originating lesson', async () => {
    await consumer.handleEscalationAnswered(payload);

    expect(embeddingPipeline.embed).toHaveBeenCalledWith(
      'lesson-1',
      'INSTRUCTOR_ANSWER',
      'escalation-1',
      'Here is the real answer.',
    );
  });

  it('skips re-embedding when the originating message had no lesson context', async () => {
    await consumer.handleEscalationAnswered({ ...payload, lessonId: null });

    expect(embeddingPipeline.embed).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
  });

  it('schedules a bounded-backoff retry with an incremented attempt counter when embedding fails', async () => {
    embeddingPipeline.embed.mockRejectedValue(new Error('OpenAI down'));

    await consumer.handleEscalationAnswered({ ...payload, attempt: 1 });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: ESCALATION_ANSWERED_RETRY_ROUTING_KEY,
        ...payload,
        attempt: 2,
      },
      2000,
      ESCALATION_ANSWERED_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    embeddingPipeline.embed.mockRejectedValue(new Error('OpenAI down'));

    await consumer.handleEscalationAnswered({ ...payload, attempt: 3 });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalledWith({
      routingKey: ESCALATION_ANSWERED_ROUTING_KEY,
      ...payload,
      attempt: 3,
    });
  });
});
