export const CHAT_COMPLETION_PROVIDER = Symbol('CHAT_COMPLETION_PROVIDER');

export interface GenerateAnswerInput {
  question: string;
  /** Retrieved `KnowledgeChunk` text, joined — the only material the model is allowed to answer from. */
  context: string;
  /** Called with each streamed token as it arrives (architecture.md §6.7). */
  onToken: (delta: string) => void;
}

export interface GeneratedAnswer {
  answer: string;
  /** 0–10 (architecture.md §6.3). */
  confidence: number;
  needsEscalation: boolean;
}

/**
 * Isolates the OpenAI SDK's chat completions endpoint behind an interface,
 * same reasoning as `IEmbeddingProvider`. The *only* contract that crosses
 * this port is "stream tokens via `onToken`, then resolve with a graded
 * structured result" — `GenerateAnswerCommandHandler` never knows this is
 * implemented as two OpenAI calls under the hood (see the OpenAI
 * implementation's doc comment for why).
 */
export interface IChatCompletionProvider {
  generateAnswer(input: GenerateAnswerInput): Promise<GeneratedAnswer>;
}
