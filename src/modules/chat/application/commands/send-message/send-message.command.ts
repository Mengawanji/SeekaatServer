import { Command } from '@nestjs/cqrs';
import { Escalation, Message } from '@prisma/client';

export interface SendMessageResult {
  userMessage: Message;
  escalation: Escalation;
}

/** Dispatched by `ChatGateway`'s `message:send` handler (api-spec.md's WebSocket table). */
export class SendMessageCommand extends Command<SendMessageResult> {
  constructor(
    readonly conversationId: string,
    readonly studentId: string,
    readonly content: string,
    readonly lessonId?: string,
  ) {
    super();
  }
}
