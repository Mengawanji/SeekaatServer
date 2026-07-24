import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../../../../database/redis/redis.constants';
import { computeContentHash } from '../../../../utils/content-hash.util';
import { QUESTION_CACHE_TTL_SECONDS } from '../../ai.constants';
import {
  CachedAnswer,
  IQuestionAnswerCache,
} from './question-answer-cache.interface';

const REDIS_KEY_PREFIX = 'ai:question-cache:';

@Injectable()
export class RedisQuestionAnswerCacheService implements IQuestionAnswerCache {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async get(
    courseId: string,
    lessonId: string | undefined,
    question: string,
  ): Promise<CachedAnswer | null> {
    const raw = await this.redis.get(
      this.buildKey(courseId, lessonId, question),
    );
    return raw ? (JSON.parse(raw) as CachedAnswer) : null;
  }

  async set(
    courseId: string,
    lessonId: string | undefined,
    question: string,
    value: CachedAnswer,
  ): Promise<void> {
    await this.redis.set(
      this.buildKey(courseId, lessonId, question),
      JSON.stringify(value),
      'EX',
      QUESTION_CACHE_TTL_SECONDS,
    );
  }

  private buildKey(
    courseId: string,
    lessonId: string | undefined,
    question: string,
  ): string {
    const normalized = question.trim().toLowerCase().replace(/\s+/g, ' ');
    const hash = computeContentHash([courseId, lessonId ?? '', normalized]);
    return `${REDIS_KEY_PREFIX}${hash}`;
  }
}
