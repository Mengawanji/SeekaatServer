import { IsUUID } from 'class-validator';

/** `Client → Server` event `conversation:join` payload (api-spec.md's WebSocket table). */
export class ConversationJoinWsDto {
  @IsUUID()
  conversationId: string;
}
