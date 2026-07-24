import {
  CoursePublishedConsumer,
  CoursePublishDecidedPayload,
} from '../course-published.consumer';
import { ICourseLessonLookupRepository } from '../../../modules/ai/domain/repositories/course-lesson-lookup.repository.interface';
import { EmbeddingPipelineService } from '../embedding-pipeline.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import {
  COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY,
  COURSE_PUBLISH_DECIDED_ROUTING_KEY,
} from '../../../queues/config/rabbitmq.constants';

describe('CoursePublishedConsumer', () => {
  let consumer: CoursePublishedConsumer;
  let courseLessonLookup: jest.Mocked<ICourseLessonLookupRepository>;
  let embeddingPipeline: jest.Mocked<EmbeddingPipelineService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const approvedPayload: CoursePublishDecidedPayload = {
    courseId: 'course-1',
    instructorId: 'instructor-1',
    decision: 'APPROVED',
  };

  beforeEach(() => {
    courseLessonLookup = {
      findLessonIdsByCourse: jest.fn(),
      findLessonContent: jest.fn(),
      findLessonsContentByCourse: jest.fn().mockResolvedValue([]),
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

    consumer = new CoursePublishedConsumer(
      courseLessonLookup,
      embeddingPipeline,
      eventPublisher,
      appConfig,
    );
  });

  it('is a no-op for a REJECTED decision', async () => {
    await consumer.handleCoursePublishDecided({
      ...approvedPayload,
      decision: 'REJECTED',
    });

    expect(
      courseLessonLookup.findLessonsContentByCourse,
    ).not.toHaveBeenCalled();
    expect(embeddingPipeline.embed).not.toHaveBeenCalled();
  });

  it('bulk-embeds every lesson in the course on APPROVED', async () => {
    courseLessonLookup.findLessonsContentByCourse.mockResolvedValue([
      {
        id: 'lesson-1',
        courseId: 'course-1',
        textContent: 'A',
        transcripts: [],
      },
      {
        id: 'lesson-2',
        courseId: 'course-1',
        textContent: 'B',
        transcripts: ['T'],
      },
    ]);

    await consumer.handleCoursePublishDecided(approvedPayload);

    expect(embeddingPipeline.embed).toHaveBeenCalledTimes(2);
    expect(embeddingPipeline.embed).toHaveBeenNthCalledWith(
      1,
      'lesson-1',
      'LESSON_CONTENT',
      'lesson-1',
      'A',
    );
    expect(embeddingPipeline.embed).toHaveBeenNthCalledWith(
      2,
      'lesson-2',
      'LESSON_CONTENT',
      'lesson-2',
      'B\n\nT',
    );
  });

  it('schedules a bounded-backoff retry with an incremented attempt counter when a lesson fails to embed', async () => {
    courseLessonLookup.findLessonsContentByCourse.mockResolvedValue([
      {
        id: 'lesson-1',
        courseId: 'course-1',
        textContent: 'A',
        transcripts: [],
      },
    ]);
    embeddingPipeline.embed.mockRejectedValue(new Error('OpenAI down'));

    await consumer.handleCoursePublishDecided({
      ...approvedPayload,
      attempt: 1,
    });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY,
        ...approvedPayload,
        attempt: 2,
      },
      2000,
      COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    courseLessonLookup.findLessonsContentByCourse.mockResolvedValue([
      {
        id: 'lesson-1',
        courseId: 'course-1',
        textContent: 'A',
        transcripts: [],
      },
    ]);
    embeddingPipeline.embed.mockRejectedValue(new Error('OpenAI down'));

    await consumer.handleCoursePublishDecided({
      ...approvedPayload,
      attempt: 3,
    });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalledWith({
      routingKey: COURSE_PUBLISH_DECIDED_ROUTING_KEY,
      ...approvedPayload,
      attempt: 3,
    });
  });
});
