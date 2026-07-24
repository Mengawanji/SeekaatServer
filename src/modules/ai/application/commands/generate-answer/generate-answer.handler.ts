import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import {
  type ICourseLessonLookupRepository,
  COURSE_LESSON_LOOKUP_REPOSITORY,
} from '../../../domain/repositories/course-lesson-lookup.repository.interface';
import {
  type IKnowledgeRetrievalProvider,
  KNOWLEDGE_RETRIEVAL_PROVIDER,
} from '../../../infrastructure/external/retrieval/knowledge-retrieval-provider.interface';
import {
  type IEmbeddingProvider,
  EMBEDDING_PROVIDER,
} from '../../../infrastructure/external/embedding/embedding-provider.interface';
import {
  type IChatCompletionProvider,
  CHAT_COMPLETION_PROVIDER,
} from '../../../infrastructure/external/llm/chat-completion-provider.interface';
import {
  type IQuestionAnswerCache,
  QUESTION_ANSWER_CACHE,
  CachedAnswer,
} from '../../../infrastructure/cache/question-answer-cache.interface';
import {
  CONFIDENCE_THRESHOLD,
  MIN_SIMILARITY_THRESHOLD,
  RETRIEVAL_TOP_K,
} from '../../../ai.constants';
import {
  GenerateAnswerCommand,
  GenerateAnswerResult,
} from './generate-answer.command';

const NO_CONTEXT_ANSWER =
  "I don't have any course material to answer that yet, so I've flagged your question for the instructor to answer directly.";

/**
 * `GenerateAnswerCommand`'s handler — the whole RAG pipeline (architecture.md
 * §6.1–§6.4): embed the question, retrieve relevant `KnowledgeChunk`s
 * scoped to the course, generate + stream an answer, apply the confidence
 * gate. Two short-circuits skip the LLM call entirely rather than risk a
 * hallucinated confident answer (implementation-plan.md's Phase 10 exit
 * criterion): an exact/near-duplicate question (Redis cache hit) and a
 * question with no relevant retrieved content at all.
 */
@CommandHandler(GenerateAnswerCommand)
export class GenerateAnswerHandler implements ICommandHandler<GenerateAnswerCommand> {
  constructor(
    @Inject(COURSE_LESSON_LOOKUP_REPOSITORY)
    private readonly courseLessonLookup: ICourseLessonLookupRepository,
    @Inject(KNOWLEDGE_RETRIEVAL_PROVIDER)
    private readonly retrievalProvider: IKnowledgeRetrievalProvider,
    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: IEmbeddingProvider,
    @Inject(CHAT_COMPLETION_PROVIDER)
    private readonly chatCompletionProvider: IChatCompletionProvider,
    @Inject(QUESTION_ANSWER_CACHE)
    private readonly questionCache: IQuestionAnswerCache,
  ) {}

  async execute(command: GenerateAnswerCommand): Promise<GenerateAnswerResult> {
    const { courseId, question, lessonId, onToken } = command;

    const cached = await this.questionCache.get(courseId, lessonId, question);
    if (cached) {
      onToken(cached.answer);
      return cached;
    }

    const lessonIds =
      await this.courseLessonLookup.findLessonIdsByCourse(courseId);
    const relevantChunks = await this.retrieveRelevant(lessonIds, question);

    const result =
      relevantChunks.length === 0
        ? this.buildNoContextResult(onToken)
        : await this.generateFromContext(question, relevantChunks, onToken);

    await this.questionCache.set(courseId, lessonId, question, result);
    return result;
  }

  private async retrieveRelevant(
    lessonIds: string[],
    question: string,
  ): Promise<{ id: string; chunkText: string }[]> {
    if (lessonIds.length === 0) {
      return [];
    }

    const [queryEmbedding] = await this.embeddingProvider.embed([question]);
    const retrieved = await this.retrievalProvider.findRelevant(
      lessonIds,
      queryEmbedding,
      RETRIEVAL_TOP_K,
    );
    return retrieved.filter(
      (chunk) => chunk.similarity >= MIN_SIMILARITY_THRESHOLD,
    );
  }

  private buildNoContextResult(onToken: (delta: string) => void): CachedAnswer {
    onToken(NO_CONTEXT_ANSWER);
    return {
      answer: NO_CONTEXT_ANSWER,
      confidence: 0,
      needsEscalation: true,
      retrievedChunkIds: [],
    };
  }

  private async generateFromContext(
    question: string,
    relevantChunks: { id: string; chunkText: string }[],
    onToken: (delta: string) => void,
  ): Promise<CachedAnswer> {
    const context = relevantChunks.map((chunk) => chunk.chunkText).join('\n\n');

    const generated = await this.chatCompletionProvider.generateAnswer({
      question,
      context,
      onToken,
    });

    return {
      answer: generated.answer,
      confidence: generated.confidence,
      needsEscalation:
        generated.confidence <= CONFIDENCE_THRESHOLD ||
        generated.needsEscalation,
      retrievedChunkIds: relevantChunks.map((chunk) => chunk.id),
    };
  }
}
