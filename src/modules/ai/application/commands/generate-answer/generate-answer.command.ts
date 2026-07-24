import { Command } from '@nestjs/cqrs';

export interface GenerateAnswerResult {
  answer: string;
  /** 0–10 (architecture.md §6.3). */
  confidence: number;
  needsEscalation: boolean;
  retrievedChunkIds: string[];
}

/**
 * Dispatched by `chat`'s `SendMessageHandler` (dependency-graph.md: `chat →
 * ai`, "command bus call only, to generate an answer") — the one point
 * where `chat` depends on `ai`. `ai` publishes no equivalent command back;
 * this is a one-way, synchronous, in-process CommandBus call, not an event.
 */
export class GenerateAnswerCommand extends Command<GenerateAnswerResult> {
  constructor(
    readonly courseId: string,
    readonly question: string,
    readonly lessonId: string | undefined,
    /** Streamed token deltas as they arrive (architecture.md §6.7) — forwarded by `chat`'s gateway to `message:chunk`. */
    readonly onToken: (delta: string) => void,
  ) {
    super();
  }
}
