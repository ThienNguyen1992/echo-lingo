import { CONVERSATION_ERROR_CODES } from '@echo-lingo/contracts';
import { APP_CONFIG, ApiException } from '@echo-lingo/nest-common';
import { Inject, Injectable, Optional } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';
import { LLM_ERROR_MESSAGES } from '../llm/llm-error-code';

import { TopicGenerationRepository } from './topic-generation.repository';

const WINDOW_MS = 24 * 60 * 60 * 1000;

export const GENERATION_CLOCK = Symbol('GENERATION_CLOCK');

/**
 * Sliding 24 h rate limit on own-topic draft generation (research R8, FR-023, T054).
 * Inserts the attempt before calling the model (so failures also count) and answers 429
 * `TOPIC_LIMIT_REACHED` with `retryAfterSec` when the quota is full.
 */
@Injectable()
export class GenerationLimit {
  constructor(
    private readonly generations: TopicGenerationRepository,
    @Inject(APP_CONFIG)
    private readonly config: Pick<ConversationConfig, 'TOPIC_GENERATIONS_PER_DAY'>,
    @Optional()
    @Inject(GENERATION_CLOCK)
    private readonly now: () => Date = () => new Date(),
  ) {}

  async consume(userId: string): Promise<void> {
    const current = this.now();
    const since = new Date(current.getTime() - WINDOW_MS);
    const attempts = await this.generations.recentAttempts(userId, since);
    if (attempts.length >= this.config.TOPIC_GENERATIONS_PER_DAY) {
      const oldest = attempts[0] ?? current;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest.getTime() + WINDOW_MS - current.getTime()) / 1000),
      );
      throw new ApiException(
        429,
        CONVERSATION_ERROR_CODES.TOPIC_LIMIT_REACHED,
        LLM_ERROR_MESSAGES.TOPIC_LIMIT_REACHED,
        { retryAfterSec },
      );
    }
    await this.generations.recordAttempt(userId, current);
  }
}
