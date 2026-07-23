import { Inject, Injectable } from '@nestjs/common';
import {
  type IConversationRepository,
  CONVERSATION_REPOSITORY,
} from '../../domain/repositories/conversation.repository.interface';
import {
  type ICourseLookupRepository,
  COURSE_LOOKUP_REPOSITORY,
} from '../../domain/repositories/course-lookup.repository.interface';
import {
  type IEnrollmentLookupRepository,
  ENROLLMENT_LOOKUP_REPOSITORY,
} from '../../domain/repositories/enrollment-lookup.repository.interface';
import { CourseNotFoundException } from '../../domain/exceptions/course-not-found.exception';
import { NotEnrolledException } from '../../domain/exceptions/not-enrolled.exception';
import { ConversationResponseDto } from '../dto/conversation-response.dto';
import { toConversationResponseDto } from '../mappers/conversation.mapper';

/**
 * `GET /courses/:id/conversation` — gets-or-creates the persistent
 * (student, course) thread. Not modeled as a CQRS command/query
 * (folder-structure.md's chat examples name only `SendMessageCommand`,
 * `AnswerEscalationCommand`, and `GetConversationHistoryQuery` — CQRS in
 * `chat` is scoped to that specific write/read split on the conversation's
 * *messages*, not every operation in the module, per architecture.md §3).
 */
@Injectable()
export class ConversationService {
  constructor(
    @Inject(CONVERSATION_REPOSITORY)
    private readonly conversationRepository: IConversationRepository,
    @Inject(COURSE_LOOKUP_REPOSITORY)
    private readonly courseLookupRepository: ICourseLookupRepository,
    @Inject(ENROLLMENT_LOOKUP_REPOSITORY)
    private readonly enrollmentLookupRepository: IEnrollmentLookupRepository,
  ) {}

  async getOrCreate(
    studentId: string,
    courseId: string,
  ): Promise<ConversationResponseDto> {
    const course =
      await this.courseLookupRepository.findPublishedById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }

    const enrolled = await this.enrollmentLookupRepository.hasActiveEnrollment(
      studentId,
      courseId,
    );
    if (!enrolled) {
      throw new NotEnrolledException();
    }

    const conversation = await this.conversationRepository.getOrCreate(
      studentId,
      courseId,
    );
    return toConversationResponseDto(conversation);
  }
}
