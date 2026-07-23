import { plainToInstance } from 'class-transformer';
import { Conversation } from '@prisma/client';
import { ConversationResponseDto } from '../dto/conversation-response.dto';

export function toConversationResponseDto(
  conversation: Conversation,
): ConversationResponseDto {
  return plainToInstance(ConversationResponseDto, conversation, {
    excludeExtraneousValues: true,
  });
}
