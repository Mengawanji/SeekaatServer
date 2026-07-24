import { Message, MessageRole } from '@prisma/client';

export const MESSAGE_REPOSITORY = Symbol('MESSAGE_REPOSITORY');

export interface CreateMessageInput {
  conversationId: string;
  role: MessageRole;
  content: string;
  lessonId?: string;
  /**
   * Explicit id, used only for `role: ASSISTANT` messages (`ai`, Phase 10):
   * the id must be known *before* the row exists so `ChatGateway` can tag
   * `message:chunk` streaming events with it while generation is still in
   * progress. Omitted for USER/INSTRUCTOR messages, which fall back to
   * Prisma's `@default(uuid())`.
   */
  id?: string;
  /** AI-only fields (Phase 10) — always both-or-neither, `role: ASSISTANT` only. */
  confidenceScore?: number;
  retrievedChunkIds?: string[];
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
