import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { CursorPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { UpdateProgressDto } from '../../application/dto/update-progress.dto';
import { LessonProgressDto } from '../../application/dto/lesson-progress.dto';
import { EnrollmentProgressResponseDto } from '../../application/dto/enrollment-progress-response.dto';
import { CreateBookmarkDto } from '../../application/dto/create-bookmark.dto';
import { BookmarkResponseDto } from '../../application/dto/bookmark-response.dto';
import { ListBookmarksResponseDto } from '../../application/dto/list-bookmarks-response.dto';
import { CreateNoteDto } from '../../application/dto/create-note.dto';
import { NoteResponseDto } from '../../application/dto/note-response.dto';
import { ListNotesResponseDto } from '../../application/dto/list-notes-response.dto';
import { ProgressService } from '../../application/services/progress.service';
import { BookmarkService } from '../../application/services/bookmark.service';
import { NoteService } from '../../application/services/note.service';

@ApiTags('enrollments')
@Controller('enrollments')
export class EnrollmentsController {
  constructor(
    private readonly progressService: ProgressService,
    private readonly bookmarkService: BookmarkService,
    private readonly noteService: NoteService,
  ) {}

  @Get(':id/progress')
  @ApiOperation({
    summary: "Get an enrollment's per-lesson progress (ownership-checked)",
  })
  @ApiResponse({ status: 200, type: EnrollmentProgressResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this enrollment',
  })
  getProgress(
    @Param('id', ParseUUIDPipe) enrollmentId: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<EnrollmentProgressResponseDto> {
    return this.progressService.getByEnrollment(enrollmentId, user.sub);
  }

  @Patch(':id/lessons/:lessonId/progress')
  @ApiOperation({
    summary:
      "Update a lesson's progress; marking the last incomplete lesson complete issues a Certificate",
  })
  @ApiResponse({ status: 200, type: LessonProgressDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this enrollment',
  })
  @ApiResponse({ status: 404, description: 'Lesson not found in this course' })
  updateProgress(
    @Param('id', ParseUUIDPipe) enrollmentId: string,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateProgressDto,
  ): Promise<LessonProgressDto> {
    return this.progressService.updateProgress(
      enrollmentId,
      user.sub,
      lessonId,
      dto,
    );
  }

  @Post(':id/bookmarks')
  @ApiOperation({
    summary: 'Create a bookmark within an enrolled course (ownership-checked)',
  })
  @ApiResponse({ status: 201, type: BookmarkResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this enrollment',
  })
  createBookmark(
    @Param('id', ParseUUIDPipe) enrollmentId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateBookmarkDto,
  ): Promise<BookmarkResponseDto> {
    return this.bookmarkService.create(enrollmentId, user.sub, dto);
  }

  @Get(':id/bookmarks')
  @ApiOperation({
    summary: "List an enrollment's bookmarks (ownership-checked)",
  })
  @ApiResponse({ status: 200, type: ListBookmarksResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this enrollment',
  })
  listBookmarks(
    @Param('id', ParseUUIDPipe) enrollmentId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: CursorPaginationQueryDto,
  ): Promise<ListBookmarksResponseDto> {
    return this.bookmarkService.listByEnrollment(enrollmentId, user.sub, query);
  }

  @Post(':id/notes')
  @ApiOperation({
    summary: 'Create a note within an enrolled course (ownership-checked)',
  })
  @ApiResponse({ status: 201, type: NoteResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this enrollment',
  })
  createNote(
    @Param('id', ParseUUIDPipe) enrollmentId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateNoteDto,
  ): Promise<NoteResponseDto> {
    return this.noteService.create(enrollmentId, user.sub, dto);
  }

  @Get(':id/notes')
  @ApiOperation({ summary: "List an enrollment's notes (ownership-checked)" })
  @ApiResponse({ status: 200, type: ListNotesResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this enrollment',
  })
  listNotes(
    @Param('id', ParseUUIDPipe) enrollmentId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: CursorPaginationQueryDto,
  ): Promise<ListNotesResponseDto> {
    return this.noteService.listByEnrollment(enrollmentId, user.sub, query);
  }
}
