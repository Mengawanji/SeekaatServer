import { Command } from '@nestjs/cqrs';
import { Escalation } from '@prisma/client';

/** Dispatched by `POST /escalations/:id/answer` (api-spec.md). */
export class AnswerEscalationCommand extends Command<Escalation> {
  constructor(
    readonly escalationId: string,
    readonly instructorId: string,
    readonly answer: string,
  ) {
    super();
  }
}
