import { Injectable } from '@nestjs/common';
import OpenAI from 'openai';
import { AppConfigService } from '../../../../../config/app-config.service';
import {
  GenerateAnswerInput,
  GeneratedAnswer,
  IChatCompletionProvider,
} from './chat-completion-provider.interface';
import {
  GRADING_JSON_SCHEMA,
  GRADING_SYSTEM_PROMPT,
  TUTOR_SYSTEM_PROMPT,
  buildGradingPrompt,
  buildUserPrompt,
} from './tutor-prompts';

interface GradingResult {
  confidence: number;
  needsEscalation: boolean;
}

/**
 * Two OpenAI calls per `generateAnswer`, not one — deliberate, not an
 * oversight. OpenAI's `response_format: json_schema` (structured outputs)
 * and token-by-token streaming don't compose cleanly: streaming a JSON
 * object means the client only ever sees raw, incrementally-growing JSON
 * text, not the isolated "answer" field's own token stream — extracting
 * that in-flight would need a partial-JSON parser tracking schema state.
 * Instead: (1) stream the answer as plain text so `onToken` gets real
 * per-token deltas immediately (architecture.md §6.7's actual latency
 * benefit), then (2) a small, fast, non-streaming follow-up call grades
 * that already-generated answer against the question/context and returns
 * the structured `{confidence, needsEscalation}` architecture.md §6.3
 * requires. This "generate, then self-grade" shape is a common, well-tested
 * RAG pattern, and keeps `IChatCompletionProvider`'s contract — and every
 * caller/test built against it — a single opaque `generateAnswer()` call.
 */
@Injectable()
export class OpenAiChatCompletionProviderService implements IChatCompletionProvider {
  private readonly client: OpenAI;
  private readonly model: string;

  constructor(appConfig: AppConfigService) {
    this.client = new OpenAI({ apiKey: appConfig.openai.apiKey });
    this.model = appConfig.openai.chatModel;
  }

  async generateAnswer(input: GenerateAnswerInput): Promise<GeneratedAnswer> {
    const answer = await this.streamAnswer(input);
    const grading = await this.gradeAnswer(input, answer);

    return {
      answer,
      confidence: grading.confidence,
      needsEscalation: grading.needsEscalation,
    };
  }

  private async streamAnswer(input: GenerateAnswerInput): Promise<string> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      stream: true,
      messages: [
        { role: 'system', content: TUTOR_SYSTEM_PROMPT },
        {
          role: 'user',
          content: buildUserPrompt(input.question, input.context),
        },
      ],
    });

    let answer = '';
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        answer += delta;
        input.onToken(delta);
      }
    }
    return answer;
  }

  private async gradeAnswer(
    input: GenerateAnswerInput,
    answer: string,
  ): Promise<GradingResult> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      response_format: {
        type: 'json_schema',
        json_schema: GRADING_JSON_SCHEMA,
      },
      messages: [
        { role: 'system', content: GRADING_SYSTEM_PROMPT },
        {
          role: 'user',
          content: buildGradingPrompt(input.question, input.context, answer),
        },
      ],
    });

    const raw = response.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw) as Partial<GradingResult>;
    return {
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0,
      needsEscalation: parsed.needsEscalation ?? true,
    };
  }
}
