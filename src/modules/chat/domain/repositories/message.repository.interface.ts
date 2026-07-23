import { Message, MessageRole } from '@prisma/client';

export const MESSAGE_REPOSITORY = Symbol('MESSAGE_REPOSITORY');

export interface CreateMessageInput {
  conversationId: string;
  role: MessageRole;
  content: string;
  lessonId?: string;
}

export interface PaginatedMessages {
  data: Message[];
  nextCursor: string | null;
}

export interface IMessageRepository {
  create(input: CreateMessageInput): Promise<Message>;

  findByConversation(
    conversationId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedMessages>;
}
