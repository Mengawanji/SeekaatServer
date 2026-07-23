import { Bookmark } from '@prisma/client';

export const BOOKMARK_REPOSITORY = Symbol('BOOKMARK_REPOSITORY');

export interface CreateBookmarkInput {
  enrollmentId: string;
  lessonId: string;
  timestampSec?: number;
  note?: string;
}

export interface PaginatedBookmarks {
  data: Bookmark[];
  nextCursor: string | null;
}

export interface IBookmarkRepository {
  create(input: CreateBookmarkInput): Promise<Bookmark>;

  findByEnrollment(
    enrollmentId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedBookmarks>;
}
