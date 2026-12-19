import { ERROR_CODES, Me, PronunciationProgress, USER_ID_HEADER } from '@echo-lingo/contracts';
import type { CefrLevel, CorrectionMode, SpeechRate, VoiceId } from '@echo-lingo/contracts';
import { APP_CONFIG, ApiException, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

/** Level used when a learner has not finished onboarding (the web sends them there first). */
export const FALLBACK_LEVEL: CefrLevel = 'A2';

/** What a turn needs to know about the learner (feature 004 reads it on every turn, uncached). */
export interface LearnerProfile {
  cefrLevel: CefrLevel;
  /** Voice and speed of the partner's speech (feature 002 profile). */
  preferredVoice: VoiceId;
  speechRate: SpeechRate;
  /** Opt-in: keep the learner's recordings for 30 days (data-model.md Message.audio_key). */
  saveRecordings: boolean;
  /** Feature 012: how the partner's corrections are shown, read on every turn (Balanced if unset). */
  correctionMode: CorrectionMode;
}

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
    return (await this.profile(userId)).cefrLevel;
  }

  /**
   * The learner's level, voice, speed and recording consent. Never cached: a change made in the
   * profile applies to the very next turn (feature 004 FR-020, FR-022).
   */
  async profile(userId: string): Promise<LearnerProfile> {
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
    const { cefrLevel, preferredVoice, speechRate, saveRecordings, correctionMode } =
      me.data.profile;
    return {
      cefrLevel: cefrLevel ?? FALLBACK_LEVEL,
      preferredVoice,
      speechRate,
      saveRecordings,
      correctionMode,
    };
  }

  /**
   * Feature 008 pronunciation average for today (`today.average`), read gracefully for feature 010
   * reports: returns `null` when user-svc is unavailable or the learner has no scored attempts.
   */
  async pronunciationAverage(userId: string): Promise<number | null> {
    try {
      const response = await this.http.send({
        method: 'GET',
        url: new URL('/users/me/pronunciation-progress', this.config.USER_SVC_URL),
        headers: { [USER_ID_HEADER]: userId },
      });
      if (!response.ok) return null;
      const parsed = PronunciationProgress.safeParse(await response.json());
      return parsed.success ? parsed.data.today.average : null;
    } catch {
      return null;
    }
  }
}

function unavailable(): ApiException {
  return new ApiException(
    503,
    ERROR_CODES.UPSTREAM_UNAVAILABLE,
    'Could not read the learner profile, please try again',
  );
}
