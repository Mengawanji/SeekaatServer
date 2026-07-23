import { Injectable } from '@nestjs/common';
import { Bookmark } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateBookmarkInput,
  IBookmarkRepository,
  PaginatedBookmarks,
} from '../../domain/repositories/bookmark.repository.interface';

@Injectable()
export class BookmarkRepository implements IBookmarkRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateBookmarkInput): Promise<Bookmark> {
    return this.prisma.bookmark.create({
      data: {
        enrollmentId: input.enrollmentId,
        lessonId: input.lessonId,
        timestampSec: input.timestampSec,
        note: input.note,
      },
    });
  }

  async findByEnrollment(
    enrollmentId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedBookmarks> {
    const rows = await this.prisma.bookmark.findMany({
      where: { enrollmentId },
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
