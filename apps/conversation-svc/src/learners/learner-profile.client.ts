import { ERROR_CODES, Me, USER_ID_HEADER } from '@echo-lingo/contracts';
import type { CefrLevel } from '@echo-lingo/contracts';
import { APP_CONFIG, ApiException, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

/** Level used when a learner has not finished onboarding (the web sends them there first). */
export const FALLBACK_LEVEL: CefrLevel = 'A2';

/**
 * Asks user-svc for the learner's CEFR level when a session starts (research R9). user-svc owns
 * profiles (Principle I): conversation-svc never reads `user_db`. The shared HTTP client adds the
 * 5 s timeout, bounded retries (GET) and the request id.
 */
@Injectable()
export class LearnerProfileClient {
  private readonly logger = new Logger(LearnerProfileClient.name);

  constructor(
    @Inject(HTTP_CLIENT) private readonly http: HttpClient,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'USER_SVC_URL'>,
  ) {}

  async level(userId: string): Promise<CefrLevel> {
    let response: Response;
    try {
      response = await this.http.send({
        method: 'GET',
        url: new URL('/users/me', this.config.USER_SVC_URL),
        headers: { [USER_ID_HEADER]: userId },
      });
    } catch (error) {
      this.logger.warn(`user-svc unreachable: ${String(error)}`);
      throw unavailable();
    }
    if (!response.ok) {
      this.logger.warn(`user-svc answered ${response.status} to GET /users/me`);
      throw unavailable();
    }
    const me = Me.safeParse(await response.json());
    if (!me.success) throw unavailable();
    return me.data.profile.cefrLevel ?? FALLBACK_LEVEL;
  }
}

function unavailable(): ApiException {
  return new ApiException(
    503,
    ERROR_CODES.UPSTREAM_UNAVAILABLE,
    'Could not read the learner profile, please try again',
  );
}
