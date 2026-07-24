import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { GenerateAnswerHandler } from './application/commands/generate-answer/generate-answer.handler';
import { TextChunkerService } from './application/services/text-chunker.service';
import { COURSE_LESSON_LOOKUP_REPOSITORY } from './domain/repositories/course-lesson-lookup.repository.interface';
import { CourseLessonLookupRepository } from './infrastructure/persistence/course-lesson-lookup.repository';
import { KNOWLEDGE_CHUNK_REPOSITORY } from './domain/repositories/knowledge-chunk.repository.interface';
import { KnowledgeChunkRepository } from './infrastructure/persistence/knowledge-chunk.repository';
import { KNOWLEDGE_RETRIEVAL_PROVIDER } from './infrastructure/external/retrieval/knowledge-retrieval-provider.interface';
import { PgvectorKnowledgeRetrievalProviderService } from './infrastructure/external/retrieval/pgvector-knowledge-retrieval-provider.service';
import { EMBEDDING_PROVIDER } from './infrastructure/external/embedding/embedding-provider.interface';
import { OpenAiEmbeddingProviderService } from './infrastructure/external/embedding/openai-embedding-provider.service';
import { CHAT_COMPLETION_PROVIDER } from './infrastructure/external/llm/chat-completion-provider.interface';
import { OpenAiChatCompletionProviderService } from './infrastructure/external/llm/openai-chat-completion-provider.service';
import { QUESTION_ANSWER_CACHE } from './infrastructure/cache/question-answer-cache.interface';
import { RedisQuestionAnswerCacheService } from './infrastructure/cache/redis-question-answer-cache.service';

/**
 * "Zero module deps" (dependency-graph.md) — no `imports` of `lessons`,
 * `courses`, or `chat`; `CourseLessonLookupRepository` reads those tables
 * directly (same "tiny lookup repository" pattern `chat` used in Phase 9).
 * No `presentation/` layer at all: `ai` has no REST endpoints (api-spec.md
 * lists none) and no gateway of its own (folder-structure.md's CQRS
 * template) — it's invoked only via `GenerateAnswerCommand` (from `chat`,
 * API process) and via `jobs/embedding-worker/`'s RabbitMQ consumers
 * (worker process, coding-standards.md §10), which import this module for
 * its exported persistence/external-provider bindings rather than
 * duplicating them.
 */
@Module({
  imports: [CqrsModule],
  providers: [
    GenerateAnswerHandler,
    TextChunkerService,
    {
      provide: COURSE_LESSON_LOOKUP_REPOSITORY,
      useClass: CourseLessonLookupRepository,
    },
    { provide: KNOWLEDGE_CHUNK_REPOSITORY, useClass: KnowledgeChunkRepository },
    {
      provide: KNOWLEDGE_RETRIEVAL_PROVIDER,
      useClass: PgvectorKnowledgeRetrievalProviderService,
    },
    { provide: EMBEDDING_PROVIDER, useClass: OpenAiEmbeddingProviderService },
    {
      provide: CHAT_COMPLETION_PROVIDER,
      useClass: OpenAiChatCompletionProviderService,
    },
    {
      provide: QUESTION_ANSWER_CACHE,
      useClass: RedisQuestionAnswerCacheService,
    },
  ],
  exports: [
    TextChunkerService,
    COURSE_LESSON_LOOKUP_REPOSITORY,
    KNOWLEDGE_CHUNK_REPOSITORY,
    EMBEDDING_PROVIDER,
  ],
})
export class AiModule {}
