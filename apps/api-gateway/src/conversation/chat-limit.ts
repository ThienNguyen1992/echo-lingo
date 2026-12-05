import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { GatewayConfig } from '../config/env.schema';
import { RATE_LIMIT_STORE } from '../rate-limit/rate-limit.module';
import type { RateLimitStore } from '../rate-limit/rate-limit.store';

const WINDOW_MS = 60_000;

/**
 * FR-006: at most `CHAT_RATE_LIMIT_PER_MINUTE` chat messages per learner per minute, counted on
 * the same store as the HTTP limits. If the store is down the message is allowed (fail open).
 */
@Injectable()
export class ChatLimit {
  private readonly logger = new Logger(ChatLimit.name);

  constructor(
    @Inject(RATE_LIMIT_STORE) private readonly store: RateLimitStore,
    @Inject(APP_CONFIG) private readonly config: Pick<GatewayConfig, 'CHAT_RATE_LIMIT_PER_MINUTE'>,
  ) {}

  async allow(userId: string): Promise<boolean> {
    try {
      const { count } = await this.store.hit(`rate-limit:chat:${userId}`, WINDOW_MS);
      return count <= this.config.CHAT_RATE_LIMIT_PER_MINUTE;
    } catch (error) {
      this.logger.warn(`chat limit store unavailable, message allowed: ${String(error)}`);
      return true;
    }
  }
}
