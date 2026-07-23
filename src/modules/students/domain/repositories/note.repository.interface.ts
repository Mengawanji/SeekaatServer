import { Note } from '@prisma/client';

export const NOTE_REPOSITORY = Symbol('NOTE_REPOSITORY');

export interface CreateNoteInput {
  enrollmentId: string;
  lessonId: string;
  content: string;
  timestampSec?: number;
}

export interface PaginatedNotes {
  data: Note[];
  nextCursor: string | null;
}

export interface INoteRepository {
  create(input: CreateNoteInput): Promise<Note>;

  findByEnrollment(
    enrollmentId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedNotes>;
}
