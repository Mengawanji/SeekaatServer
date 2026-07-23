export const CHAT_REALTIME_GATEWAY = Symbol('CHAT_REALTIME_GATEWAY');

/**
 * Port the application layer depends on to push a `/chat` WebSocket event
 * into a conversation's room from a REST-triggered flow (`AnswerEscalationCommandHandler`,
 * invoked from `POST /escalations/:id/answer` — not itself a socket
 * handler, so it has no socket connection of its own to emit on).
 * Implemented by the real `ChatGateway` (presentation layer), registered via
 * `useExisting` so both resolve to the same instance — the same
 * "small port interface, infra/presentation implements it" shape used
 * throughout this codebase (e.g. `students`' `ICertificateStorageClient`).
 */
export interface IChatRealtimeGateway {
  /** `Server → Client` event `escalation:answered` — api-spec.md's WebSocket table. */
  emitEscalationAnswered(
    conversationId: string,
    escalationId: string,
    instructorAnswer: string,
  ): void;
}
