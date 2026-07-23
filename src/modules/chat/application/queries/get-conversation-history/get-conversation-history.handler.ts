import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { Role } from '@prisma/client';
import {
  type IConversationRepository,
  CONVERSATION_REPOSITORY,
} from '../../../domain/repositories/conversation.repository.interface';
import {
  type IMessageRepository,
  MESSAGE_REPOSITORY,
} from '../../../domain/repositories/message.repository.interface';
import { ConversationNotFoundException } from '../../../domain/exceptions/conversation-not-found.exception';
import { OwnershipViolationException } from '../../../../../common/exceptions/ownership-violation.exception';
import { ListMessagesResponseDto } from '../../dto/list-messages-response.dto';
import { CursorPaginationMetaDto } from '../../../../../common/base-classes/paginated-response.dto';
import { toMessageResponseDto } from '../../mappers/message.mapper';
import { GetConversationHistoryQuery } from './get-conversation-history.query';

/**
 * Handles `GET /conversations/:id/messages [cursor]` (api-spec.md).
 * Ownership-checked: the conversation's own student, the course's owning
 * instructor (needs context to answer escalations), or an admin.
 */
@QueryHandler(GetConversationHistoryQuery)
export class GetConversationHistoryHandler implements IQueryHandler<GetConversationHistoryQuery> {
  constructor(
    @Inject(CONVERSATION_REPOSITORY)
    private readonly conversationRepository: IConversationRepository,
    @Inject(MESSAGE_REPOSITORY)
    private readonly messageRepository: IMessageRepository,
  ) {}

  async execute(
    query: GetConversationHistoryQuery,
  ): Promise<ListMessagesResponseDto> {
    const { conversationId, callerId, callerRole, cursor, limit } = query;

    const conversation =
      await this.conversationRepository.findByIdWithCourse(conversationId);
    if (!conversation) {
      throw new ConversationNotFoundException();
    }

    const isOwningStudent = conversation.studentId === callerId;
    const isOwningInstructor =
      callerRole === Role.INSTRUCTOR &&
      conversation.course.instructorId === callerId;
    const isAdmin = callerRole === Role.ADMIN;
    if (!isOwningStudent && !isOwningInstructor && !isAdmin) {
      throw new OwnershipViolationException();
    }

    const { data, nextCursor } =
      await this.messageRepository.findByConversation(
        conversationId,
        cursor,
        limit,
      );

    return new ListMessagesResponseDto(
      data.map(toMessageResponseDto),
      new CursorPaginationMetaDto(nextCursor),
    );
  }
}
