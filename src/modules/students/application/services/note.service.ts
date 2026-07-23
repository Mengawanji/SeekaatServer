import { Inject, Injectable } from '@nestjs/common';
import {
  type INoteRepository,
  NOTE_REPOSITORY,
} from '../../domain/repositories/note.repository.interface';
import { EnrollmentAccessService } from './enrollment-access.service';
import { CreateNoteDto } from '../dto/create-note.dto';
import { NoteResponseDto } from '../dto/note-response.dto';
import { ListNotesResponseDto } from '../dto/list-notes-response.dto';
import { CursorPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { CursorPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';
import { toNoteResponseDto } from '../mappers/note.mapper';

@Injectable()
export class NoteService {
  constructor(
    @Inject(NOTE_REPOSITORY)
    private readonly noteRepository: INoteRepository,
    private readonly enrollmentAccessService: EnrollmentAccessService,
  ) {}

  async create(
    enrollmentId: string,
    callerId: string,
    dto: CreateNoteDto,
  ): Promise<NoteResponseDto> {
    const enrollment =
      await this.enrollmentAccessService.requireOwnedEnrollment(
        enrollmentId,
        callerId,
      );
    await this.enrollmentAccessService.requireLessonInCourse(
      enrollment.courseId,
      dto.lessonId,
    );

    const note = await this.noteRepository.create({
      enrollmentId,
      lessonId: dto.lessonId,
      content: dto.content,
      timestampSec: dto.timestampSec,
    });
    return toNoteResponseDto(note);
  }

  async listByEnrollment(
    enrollmentId: string,
    callerId: string,
    query: CursorPaginationQueryDto,
  ): Promise<ListNotesResponseDto> {
    await this.enrollmentAccessService.requireOwnedEnrollment(
      enrollmentId,
      callerId,
    );

    const { data, nextCursor } = await this.noteRepository.findByEnrollment(
      enrollmentId,
      query.cursor,
      query.limit,
    );

    return new ListNotesResponseDto(
      data.map(toNoteResponseDto),
      new CursorPaginationMetaDto(nextCursor),
    );
  }
}
