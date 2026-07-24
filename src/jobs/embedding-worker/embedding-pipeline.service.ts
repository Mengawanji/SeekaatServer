import { Inject, Injectable } from '@nestjs/common';
import { KnowledgeSourceType } from '@prisma/client';
import { TextChunkerService } from '../../modules/ai/application/services/text-chunker.service';
import {
  type IKnowledgeChunkRepository,
  KNOWLEDGE_CHUNK_REPOSITORY,
} from '../../modules/ai/domain/repositories/knowledge-chunk.repository.interface';
import {
  type IEmbeddingProvider,
  EMBEDDING_PROVIDER,
} from '../../modules/ai/infrastructure/external/embedding/embedding-provider.interface';

/**
 * Shared chunk → embed → replace pipeline (architecture.md §6.1), reused by
 * all three `jobs/embedding-worker/` consumers — the only thing that
 * differs between them is which source text they hand in and which
 * `(sourceType, sourceId)` the resulting chunks are attached to.
 */
@Injectable()
export class EmbeddingPipelineService {
  constructor(
    private readonly textChunker: TextChunkerService,
    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: IEmbeddingProvider,
    @Inject(KNOWLEDGE_CHUNK_REPOSITORY)
    private readonly chunkRepository: IKnowledgeChunkRepository,
  ) {}

  async embed(
    lessonId: string,
    sourceType: KnowledgeSourceType,
    sourceId: string,
    text: string,
  ): Promise<void> {
    const chunkTexts = this.textChunker.chunk(text);
    if (chunkTexts.length === 0) {
      // Still clears out stale chunks — e.g. a lesson edited down to no content.
      await this.chunkRepository.replaceForSource(
        lessonId,
        sourceType,
        sourceId,
        [],
      );
      return;
    }

    const embeddings = await this.embeddingProvider.embed(chunkTexts);
    await this.chunkRepository.replaceForSource(
      lessonId,
      sourceType,
      sourceId,
      chunkTexts.map((chunkText, chunkIndex) => ({
        chunkText,
        chunkIndex,
        embedding: embeddings[chunkIndex],
      })),
    );
  }
}
