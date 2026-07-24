import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { AiModule } from '../../modules/ai/ai.module';
import { EmbeddingPipelineService } from './embedding-pipeline.service';
import { LessonContentConsumer } from './lesson-content.consumer';
import { CoursePublishedConsumer } from './course-published.consumer';
import { EscalationAnsweredConsumer } from './escalation-answered.consumer';

/**
 * Imported only by `WorkerModule` (worker.main.ts) — never by `AppModule` —
 * so these three `@RabbitSubscribe` consumers only ever run in the separate
 * worker process (coding-standards.md §10), mirroring
 * `TranscodeWorkerModule` exactly. Imports `AiModule` for its exported
 * `TextChunkerService` / `COURSE_LESSON_LOOKUP_REPOSITORY` /
 * `KNOWLEDGE_CHUNK_REPOSITORY` / `EMBEDDING_PROVIDER` bindings rather than
 * redefining them here — `AiModule` itself stays free of any RabbitMQ
 * concern (it's also loaded into the API process, via `ChatModule`, where
 * none of that applies).
 */
@Module({
  imports: [QueuesModule, AiModule],
  providers: [
    EmbeddingPipelineService,
    LessonContentConsumer,
    CoursePublishedConsumer,
    EscalationAnsweredConsumer,
  ],
})
export class EmbeddingWorkerModule {}
