import { MessageRole, Prisma } from '@prisma/client';
import { toMessageResponseDto } from '../application/mappers/message.mapper';

describe('toMessageResponseDto', () => {
  it('converts a null confidenceScore to null', () => {
    const dto = toMessageResponseDto({
      id: 'm1',
      conversationId: 'c1',
      role: MessageRole.USER,
      content: 'hi',
      lessonId: null,
      confidenceScore: null,
      retrievedChunkIds: [],
      createdAt: new Date(),
    });

    expect(dto.confidenceScore).toBeNull();
  });

  /**
   * Regression test: `plainToInstance` used to crash on a non-null Prisma
   * `Decimal` here — with no `@Type()` on the DTO field, class-transformer
   * fell back to treating the *source value's own constructor* (decimal.js'
   * `Decimal`) as the target type and called `new Decimal()` with no
   * arguments to clone it, which decimal.js itself throws on ("Invalid
   * argument: undefined"). Never exercised before `ai` (Phase 10) — every
   * message was USER/INSTRUCTOR (`confidenceScore` always null) until
   * ASSISTANT messages carrying a real score existed. Fixed by not
   * `@Expose()`-ing the field at all; `toMessageResponseDto` sets it by hand.
   */
  it('converts a Decimal confidenceScore to a plain number without crashing', () => {
    const dto = toMessageResponseDto({
      id: 'm1',
      conversationId: 'c1',
      role: MessageRole.ASSISTANT,
      content: 'A closure captures its enclosing scope.',
      lessonId: 'lesson-1',
      confidenceScore: new Prisma.Decimal(8.5),
      retrievedChunkIds: ['chunk-1'],
      createdAt: new Date(),
    });

    expect(dto.confidenceScore).toBe(8.5);
  });
});
