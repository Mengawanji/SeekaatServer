import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../database/prisma/prisma.service';
import {
  IKnowledgeRetrievalProvider,
  RetrievedChunk,
} from './knowledge-retrieval-provider.interface';

interface RetrievalRow {
  id: string;
  chunkText: string;
  similarity: number;
}

@Injectable()
export class PgvectorKnowledgeRetrievalProviderService implements IKnowledgeRetrievalProvider {
  constructor(private readonly prisma: PrismaService) {}

  async findRelevant(
    lessonIds: string[],
    queryEmbedding: number[],
    topK: number,
  ): Promise<RetrievedChunk[]> {
    if (lessonIds.length === 0) {
      return [];
    }

    // See `KnowledgeChunkRepository`'s identical note: pgvector's halfvec
    // input format is a `[v1,v2,...]` string literal, not a Postgres array.
    const vectorLiteral = `[${queryEmbedding.join(',')}]`;

    const rows = await this.prisma.$queryRaw<RetrievalRow[]>`
      SELECT id, "chunkText", 1 - (embedding <=> ${vectorLiteral}::halfvec) AS similarity
      FROM knowledge_chunks
      WHERE "lessonId" IN (${Prisma.join(lessonIds)})
      ORDER BY embedding <=> ${vectorLiteral}::halfvec
      LIMIT ${topK}
    `;

    return rows.map((row) => ({
      id: row.id,
      chunkText: row.chunkText,
      similarity: Number(row.similarity),
    }));
  }
}
