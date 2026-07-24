import {
  LessonContentConsumer,
  LessonContentUpdatedPayload,
} from '../lesson-content.consumer';
import { ICourseLessonLookupRepository } from '../../../modules/ai/domain/repositories/course-lesson-lookup.repository.interface';
import { EmbeddingPipelineService } from '../embedding-pipeline.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import {
  LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY,
  LESSON_CONTENT_UPDATED_ROUTING_KEY,
} from '../../../queues/config/rabbitmq.constants';

describe('LessonContentConsumer', () => {
  let consumer: LessonContentConsumer;
  let courseLessonLookup: jest.Mocked<ICourseLessonLookupRepository>;
  let embeddingPipeline: jest.Mocked<EmbeddingPipelineService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const payload: LessonContentUpdatedPayload = {
    lessonId: 'lesson-1',
    courseId: 'course-1',
  };

  beforeEach(() => {
    courseLessonLookup = {
      findLessonIdsByCourse: jest.fn(),
      findLessonContent: jest.fn(),
      findLessonsContentByCourse: jest.fn(),
    };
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

    consumer = new LessonContentConsumer(
      courseLessonLookup,
      embeddingPipeline,
      eventPublisher,
      appConfig,
    );
  });

  it('re-embeds the lesson from its textContent + asset transcripts', async () => {
    courseLessonLookup.findLessonContent.mockResolvedValue({
      id: 'lesson-1',
      courseId: 'course-1',
      textContent: 'Lesson body.',
      transcripts: ['Transcript one.', 'Transcript two.'],
    });

    await consumer.handleLessonContentUpdated(payload);

    expect(embeddingPipeline.embed).toHaveBeenCalledWith(
      'lesson-1',
      'LESSON_CONTENT',
      'lesson-1',
      'Lesson body.\n\nTranscript one.\n\nTranscript two.',
    );
    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
  });

  it('no-ops when the lesson no longer exists (deleted since the event was published)', async () => {
    courseLessonLookup.findLessonContent.mockResolvedValue(null);

    await consumer.handleLessonContentUpdated(payload);

    expect(embeddingPipeline.embed).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
  });

  it('schedules a bounded-backoff retry with an incremented attempt counter when embedding fails', async () => {
    courseLessonLookup.findLessonContent.mockResolvedValue({
      id: 'lesson-1',
      courseId: 'course-1',
      textContent: 'Lesson body.',
      transcripts: [],
    });
    embeddingPipeline.embed.mockRejectedValue(new Error('OpenAI down'));

    await consumer.handleLessonContentUpdated({ ...payload, attempt: 1 });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY,
        ...payload,
        attempt: 2,
      },
      2000,
      LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    courseLessonLookup.findLessonContent.mockResolvedValue({
      id: 'lesson-1',
      courseId: 'course-1',
      textContent: 'Lesson body.',
      transcripts: [],
    });
    embeddingPipeline.embed.mockRejectedValue(new Error('OpenAI down'));

    await consumer.handleLessonContentUpdated({ ...payload, attempt: 3 });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalledWith({
      routingKey: LESSON_CONTENT_UPDATED_ROUTING_KEY,
      ...payload,
      attempt: 3,
    });
  });
});
