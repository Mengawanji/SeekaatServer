import { Query } from '@nestjs/cqrs';
import { Role } from '@prisma/client';
import { ListMessagesResponseDto } from '../../dto/list-messages-response.dto';

/** Dispatched by `GET /conversations/:id/messages [cursor]` (api-spec.md). */
export class GetConversationHistoryQuery extends Query<ListMessagesResponseDto> {
  constructor(
    readonly conversationId: string,
    readonly callerId: string,
    readonly callerRole: Role,
    readonly cursor: string | undefined,
    readonly limit: number,
  ) {
    super();
  }
}
