import { Inject, Injectable } from '@nestjs/common';
import {
  type IBookmarkRepository,
  BOOKMARK_REPOSITORY,
} from '../../domain/repositories/bookmark.repository.interface';
import { EnrollmentAccessService } from './enrollment-access.service';
import { CreateBookmarkDto } from '../dto/create-bookmark.dto';
import { BookmarkResponseDto } from '../dto/bookmark-response.dto';
import { ListBookmarksResponseDto } from '../dto/list-bookmarks-response.dto';
import { CursorPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { CursorPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';
import { toBookmarkResponseDto } from '../mappers/bookmark.mapper';

@Injectable()
export class BookmarkService {
  constructor(
    @Inject(BOOKMARK_REPOSITORY)
    private readonly bookmarkRepository: IBookmarkRepository,
    private readonly enrollmentAccessService: EnrollmentAccessService,
  ) {}

  async create(
    enrollmentId: string,
    callerId: string,
    dto: CreateBookmarkDto,
  ): Promise<BookmarkResponseDto> {
    const enrollment =
      await this.enrollmentAccessService.requireOwnedEnrollment(
        enrollmentId,
        callerId,
      );
    await this.enrollmentAccessService.requireLessonInCourse(
      enrollment.courseId,
      dto.lessonId,
    );

    const bookmark = await this.bookmarkRepository.create({
      enrollmentId,
      lessonId: dto.lessonId,
      timestampSec: dto.timestampSec,
      note: dto.note,
    });
    return toBookmarkResponseDto(bookmark);
  }

  async listByEnrollment(
    enrollmentId: string,
    callerId: string,
    query: CursorPaginationQueryDto,
  ): Promise<ListBookmarksResponseDto> {
    await this.enrollmentAccessService.requireOwnedEnrollment(
      enrollmentId,
      callerId,
    );

    const { data, nextCursor } = await this.bookmarkRepository.findByEnrollment(
      enrollmentId,
      query.cursor,
      query.limit,
    );

    return new ListBookmarksResponseDto(
      data.map(toBookmarkResponseDto),
      new CursorPaginationMetaDto(nextCursor),
    );
  }
}
