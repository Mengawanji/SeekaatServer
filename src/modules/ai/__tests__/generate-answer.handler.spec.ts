import { GenerateAnswerHandler } from '../application/commands/generate-answer/generate-answer.handler';
import { GenerateAnswerCommand } from '../application/commands/generate-answer/generate-answer.command';
import { ICourseLessonLookupRepository } from '../domain/repositories/course-lesson-lookup.repository.interface';
import { IKnowledgeRetrievalProvider } from '../infrastructure/external/retrieval/knowledge-retrieval-provider.interface';
import { IEmbeddingProvider } from '../infrastructure/external/embedding/embedding-provider.interface';
import { IChatCompletionProvider } from '../infrastructure/external/llm/chat-completion-provider.interface';
import { IQuestionAnswerCache } from '../infrastructure/cache/question-answer-cache.interface';
import { CONFIDENCE_THRESHOLD } from '../ai.constants';

describe('GenerateAnswerHandler (RAG pipeline + confidence gate — Phase 10 exit criterion)', () => {
  let handler: GenerateAnswerHandler;
  let courseLessonLookup: jest.Mocked<ICourseLessonLookupRepository>;
  let retrievalProvider: jest.Mocked<IKnowledgeRetrievalProvider>;
  let embeddingProvider: jest.Mocked<IEmbeddingProvider>;
  let chatCompletionProvider: jest.Mocked<IChatCompletionProvider>;
  let questionCache: jest.Mocked<IQuestionAnswerCache>;
  const onToken = jest.fn();

  beforeEach(() => {
    courseLessonLookup = {
      findLessonIdsByCourse: jest.fn().mockResolvedValue(['lesson-1']),
      findLessonContent: jest.fn(),
      findLessonsContentByCourse: jest.fn(),
    };
    retrievalProvider = { findRelevant: jest.fn().mockResolvedValue([]) };
    embeddingProvider = {
      embed: jest.fn().mockResolvedValue([[0.1, 0.2, 0.3]]),
    };
    chatCompletionProvider = { generateAnswer: jest.fn() };
    questionCache = { get: jest.fn().mockResolvedValue(null), set: jest.fn() };

    handler = new GenerateAnswerHandler(
      courseLessonLookup,
      retrievalProvider,
      embeddingProvider,
      chatCompletionProvider,
      questionCache,
    );
    onToken.mockClear();
  });

  it('returns the cached answer and replays it via onToken without touching retrieval/embedding/LLM when the question cache hits', async () => {
    questionCache.get.mockResolvedValue({
      answer: 'Cached answer',
      confidence: 9,
      needsEscalation: false,
      retrievedChunkIds: ['chunk-1'],
    });

    const result = await handler.execute(
      new GenerateAnswerCommand(
        'course-1',
        'What is a closure?',
        'lesson-1',
        onToken,
      ),
    );

    expect(result).toEqual({
      answer: 'Cached answer',
      confidence: 9,
      needsEscalation: false,
      retrievedChunkIds: ['chunk-1'],
    });
    expect(onToken).toHaveBeenCalledWith('Cached answer');
    expect(courseLessonLookup.findLessonIdsByCourse).not.toHaveBeenCalled();
    expect(embeddingProvider.embed).not.toHaveBeenCalled();
    expect(chatCompletionProvider.generateAnswer).not.toHaveBeenCalled();
  });

  it('escalates without calling the LLM when the course has no lessons at all', async () => {
    courseLessonLookup.findLessonIdsByCourse.mockResolvedValue([]);

    const result = await handler.execute(
      new GenerateAnswerCommand(
        'course-1',
        'What is a closure?',
        undefined,
        onToken,
      ),
    );

    expect(result.needsEscalation).toBe(true);
    expect(result.confidence).toBe(0);
    expect(result.retrievedChunkIds).toEqual([]);
    expect(embeddingProvider.embed).not.toHaveBeenCalled();
    expect(retrievalProvider.findRelevant).not.toHaveBeenCalled();
    expect(chatCompletionProvider.generateAnswer).not.toHaveBeenCalled();
    expect(onToken).toHaveBeenCalledTimes(1);
    expect(questionCache.set).toHaveBeenCalledWith(
      'course-1',
      undefined,
      'What is a closure?',
      result,
    );
  });

  it('escalates without calling the LLM when retrieval returns no chunks above the similarity threshold (exit criterion)', async () => {
    retrievalProvider.findRelevant.mockResolvedValue([
      { id: 'chunk-1', chunkText: 'unrelated', similarity: 0.1 },
    ]);

    const result = await handler.execute(
      new GenerateAnswerCommand(
        'course-1',
        'What is a closure?',
        'lesson-1',
        onToken,
      ),
    );

    expect(embeddingProvider.embed).toHaveBeenCalledWith([
      'What is a closure?',
    ]);
    expect(result.needsEscalation).toBe(true);
    expect(result.confidence).toBe(0);
    expect(result.retrievedChunkIds).toEqual([]);
    expect(chatCompletionProvider.generateAnswer).not.toHaveBeenCalled();
  });

  it('generates from relevant context and does not escalate when confidence clears the gate', async () => {
    retrievalProvider.findRelevant.mockResolvedValue([
      {
        id: 'chunk-1',
        chunkText: 'Closures capture variables.',
        similarity: 0.9,
      },
      {
        id: 'chunk-2',
        chunkText: 'They are used for encapsulation.',
        similarity: 0.8,
      },
    ]);
    chatCompletionProvider.generateAnswer.mockResolvedValue({
      answer: 'A closure captures its surrounding scope.',
      confidence: CONFIDENCE_THRESHOLD + 1,
      needsEscalation: false,
    });

    const result = await handler.execute(
      new GenerateAnswerCommand(
        'course-1',
        'What is a closure?',
        'lesson-1',
        onToken,
      ),
    );

    expect(chatCompletionProvider.generateAnswer).toHaveBeenCalledWith({
      question: 'What is a closure?',
      context:
        'Closures capture variables.\n\nThey are used for encapsulation.',
      onToken,
    });
    expect(result).toEqual({
      answer: 'A closure captures its surrounding scope.',
      confidence: CONFIDENCE_THRESHOLD + 1,
      needsEscalation: false,
      retrievedChunkIds: ['chunk-1', 'chunk-2'],
    });
  });

  it('escalates when the generated confidence is at or below the threshold, even if the model says needsEscalation=false', async () => {
    retrievalProvider.findRelevant.mockResolvedValue([
      { id: 'chunk-1', chunkText: 'Some context.', similarity: 0.9 },
    ]);
    chatCompletionProvider.generateAnswer.mockResolvedValue({
      answer: 'Maybe this is right?',
      confidence: CONFIDENCE_THRESHOLD,
      needsEscalation: false,
    });

    const result = await handler.execute(
      new GenerateAnswerCommand(
        'course-1',
        'What is a closure?',
        'lesson-1',
        onToken,
      ),
    );

    expect(result.needsEscalation).toBe(true);
  });

  it('escalates when the model sets needsEscalation=true even with high confidence', async () => {
    retrievalProvider.findRelevant.mockResolvedValue([
      { id: 'chunk-1', chunkText: 'Some context.', similarity: 0.9 },
    ]);
    chatCompletionProvider.generateAnswer.mockResolvedValue({
      answer: 'This looks right but I want a human to check.',
      confidence: 9,
      needsEscalation: true,
    });

    const result = await handler.execute(
      new GenerateAnswerCommand(
        'course-1',
        'What is a closure?',
        'lesson-1',
        onToken,
      ),
    );

    expect(result.needsEscalation).toBe(true);
  });

  it('caches the generated result keyed by course/lesson/question', async () => {
    retrievalProvider.findRelevant.mockResolvedValue([
      { id: 'chunk-1', chunkText: 'Some context.', similarity: 0.9 },
    ]);
    chatCompletionProvider.generateAnswer.mockResolvedValue({
      answer: 'Answer',
      confidence: 9,
      needsEscalation: false,
    });

    const result = await handler.execute(
      new GenerateAnswerCommand(
        'course-1',
        'What is a closure?',
        'lesson-1',
        onToken,
      ),
    );

    expect(questionCache.set).toHaveBeenCalledWith(
      'course-1',
      'lesson-1',
      'What is a closure?',
      result,
    );
  });
});
