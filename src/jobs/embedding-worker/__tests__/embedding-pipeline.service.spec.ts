import { KnowledgeSourceType } from '@prisma/client';
import { EmbeddingPipelineService } from '../embedding-pipeline.service';
import { TextChunkerService } from '../../../modules/ai/application/services/text-chunker.service';
import { IEmbeddingProvider } from '../../../modules/ai/infrastructure/external/embedding/embedding-provider.interface';
import { IKnowledgeChunkRepository } from '../../../modules/ai/domain/repositories/knowledge-chunk.repository.interface';

describe('EmbeddingPipelineService (shared chunk -> embed -> replace pipeline)', () => {
  let pipeline: EmbeddingPipelineService;
  let textChunker: jest.Mocked<TextChunkerService>;
  let embeddingProvider: jest.Mocked<IEmbeddingProvider>;
  let chunkRepository: jest.Mocked<IKnowledgeChunkRepository>;

  beforeEach(() => {
    textChunker = {
      chunk: jest.fn(),
    } as unknown as jest.Mocked<TextChunkerService>;
    embeddingProvider = { embed: jest.fn() };
    chunkRepository = { replaceForSource: jest.fn() };

    pipeline = new EmbeddingPipelineService(
      textChunker,
      embeddingProvider,
      chunkRepository,
    );
  });

  it('clears existing chunks without calling the embedding provider when the text produces no chunks', async () => {
    textChunker.chunk.mockReturnValue([]);

    await pipeline.embed(
      'lesson-1',
      KnowledgeSourceType.LESSON_CONTENT,
      'lesson-1',
      '',
    );

    expect(embeddingProvider.embed).not.toHaveBeenCalled();
    expect(chunkRepository.replaceForSource).toHaveBeenCalledWith(
      'lesson-1',
      KnowledgeSourceType.LESSON_CONTENT,
      'lesson-1',
      [],
    );
  });

  it('embeds each chunk and replaces the source chunks in chunk-index order', async () => {
    textChunker.chunk.mockReturnValue(['First chunk.', 'Second chunk.']);
    embeddingProvider.embed.mockResolvedValue([
      [0.1, 0.2],
      [0.3, 0.4],
    ]);

    await pipeline.embed(
      'lesson-1',
      KnowledgeSourceType.INSTRUCTOR_ANSWER,
      'escalation-1',
      'First chunk.\n\nSecond chunk.',
    );

    expect(embeddingProvider.embed).toHaveBeenCalledWith([
      'First chunk.',
      'Second chunk.',
    ]);
    expect(chunkRepository.replaceForSource).toHaveBeenCalledWith(
      'lesson-1',
      KnowledgeSourceType.INSTRUCTOR_ANSWER,
      'escalation-1',
      [
        { chunkText: 'First chunk.', chunkIndex: 0, embedding: [0.1, 0.2] },
        { chunkText: 'Second chunk.', chunkIndex: 1, embedding: [0.3, 0.4] },
      ],
    );
  });
});
