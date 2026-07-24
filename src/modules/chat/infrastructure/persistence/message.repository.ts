import { Injectable } from '@nestjs/common';
import { Message } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateMessageInput,
  IMessageRepository,
  PaginatedMessages,
} from '../../domain/repositories/message.repository.interface';

@Injectable()
export class MessageRepository implements IMessageRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateMessageInput): Promise<Message> {
    return this.prisma.message.create({
      data: {
        id: input.id,
        conversationId: input.conversationId,
        role: input.role,
        content: input.content,
        lessonId: input.lessonId,
        confidenceScore: input.confidenceScore,
        retrievedChunkIds: input.retrievedChunkIds,
      },
    });
  }

  async findByConversation(
    conversationId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedMessages> {
    const rows = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });

    const hasMore = rows.length > limit;
    const data = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    return { data, nextCursor };
  }
}
