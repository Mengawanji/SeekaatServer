import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { KnowledgeSourceType } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  ChunkInput,
  IKnowledgeChunkRepository,
} from '../../domain/repositories/knowledge-chunk.repository.interface';

/**
 * Raw `$queryRaw`/`$executeRaw` throughout (never `$queryRawUnsafe` or string
 * concatenation, architecture.md §5) — `embedding` is `Unsupported("halfvec(3072)")`
 * (database-schema.md §1), so Prisma Client's normal `create`/`createMany`
 * input types don't include it at all.
 */
@Injectable()
export class KnowledgeChunkRepository implements IKnowledgeChunkRepository {
  constructor(private readonly prisma: PrismaService) {}

  async replaceForSource(
    lessonId: string,
    sourceType: KnowledgeSourceType,
    sourceId: string,
    chunks: ChunkInput[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        DELETE FROM knowledge_chunks
        WHERE "sourceType" = ${sourceType}::"KnowledgeSourceType" AND "sourceId" = ${sourceId}
      `;

      for (const chunk of chunks) {
        // pgvector's halfvec input format is a `[v1,v2,...]` string literal,
        // not a Postgres array — passing `chunk.embedding` directly would
        // serialize as `{v1,v2,...}` (node-postgres's ARRAY encoding),
        // which `::halfvec` cannot parse.
        const vectorLiteral = `[${chunk.embedding.join(',')}]`;
        await tx.$executeRaw`
          INSERT INTO knowledge_chunks
            (id, "lessonId", "sourceType", "sourceId", "chunkText", "chunkIndex", embedding, "createdAt")
          VALUES (
            ${randomUUID()},
            ${lessonId},
            ${sourceType}::"KnowledgeSourceType",
            ${sourceId},
            ${chunk.chunkText},
            ${chunk.chunkIndex},
            ${vectorLiteral}::halfvec,
            now()
          )
        `;
      }
    });
  }
}
