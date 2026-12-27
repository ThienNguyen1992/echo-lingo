import {
  REVIEW_LIMITS,
  ReviewQueue,
  TargetWordText,
  USER_ID_HEADER,
  WEAKNESS_LIMITS,
} from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

/** Port: the review words a practice session (feature 014, FR-017) or a free talk can use. Reading only. */
export abstract class ReviewWordsClient {
  /**
   * At most 5 words or short phrases, due ones first; `[]` when there are none, on a failure, or after
   * `timeoutMs` (the usual limit of a call when unset).
   */
  abstract words(userId: string, timeoutMs?: number): Promise<string[]>;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): the port over user-svc's
 * review queue (research R7). user-svc owns the cards (Principle I); the queue is only read, so no
 * card, schedule or count changes (SC-005). A failure leaves the words out instead of stopping the
 * practice or the reply.
 */
@Injectable()
export class HttpReviewWordsClient extends ReviewWordsClient {
  private readonly logger = new Logger(ReviewWordsClient.name);

  constructor(
    @Inject(HTTP_CLIENT) private readonly http: HttpClient,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'USER_SVC_URL'>,
  ) {
    super();
  }

  async words(userId: string, timeoutMs?: number): Promise<string[]> {
    try {
      const response = await this.http.send({
        method: 'GET',
        url: new URL(`/review/queue?limit=${REVIEW_LIMITS.roundSize}`, this.config.USER_SVC_URL),
        headers: { [USER_ID_HEADER]: userId },
        timeoutMs,
      });
      if (!response.ok) return this.leftOut(`user-svc answered ${response.status}`);
      const queue = ReviewQueue.safeParse(await response.json());
      return queue.success ? usableWords(queue.data) : this.leftOut('unexpected body');
    } catch {
      return this.leftOut('user-svc unreachable');
    }
  }

  /** Never logs the body or the error text: they could hold learner data (FR-028). */
  private leftOut(reason: string): string[] {
    this.logger.warn(`review words left out: ${reason}`);
    return [];
  }
}

/** Word and phrase cards that can be a target word, so what the preview shows is what is practised. */
function usableWords({ cards }: ReviewQueue): string[] {
  const words = new Set<string>();
  for (const { kind, prompt } of cards) {
    if (kind !== 'word' && kind !== 'phrase') continue;
    const word = TargetWordText.safeParse(prompt);
    if (word.success) words.add(word.data);
  }
  return [...words].slice(0, WEAKNESS_LIMITS.maxReviewWords);
}
