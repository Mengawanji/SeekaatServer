import { Injectable } from '@nestjs/common';
import { Note } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateNoteInput,
  INoteRepository,
  PaginatedNotes,
} from '../../domain/repositories/note.repository.interface';

@Injectable()
export class NoteRepository implements INoteRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateNoteInput): Promise<Note> {
    return this.prisma.note.create({
      data: {
        enrollmentId: input.enrollmentId,
        lessonId: input.lessonId,
        content: input.content,
        timestampSec: input.timestampSec,
      },
    });
  }

  async findByEnrollment(
    enrollmentId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedNotes> {
    const rows = await this.prisma.note.findMany({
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
