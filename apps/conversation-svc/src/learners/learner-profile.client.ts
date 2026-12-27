import { ERROR_CODES, Me, USER_ID_HEADER } from '@echo-lingo/contracts';
import type {
  CefrLevel,
  CorrectionMode,
  LearningGoal,
  SpeechRate,
  VoiceId,
} from '@echo-lingo/contracts';
import { APP_CONFIG, ApiException, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

/** Level used when a learner has not finished onboarding (the web sends them there first). */
export const FALLBACK_LEVEL: CefrLevel = 'A2';

/** What a turn needs to know about the learner (feature 004 reads it on every turn, uncached). */
export interface LearnerProfile {
  cefrLevel: CefrLevel;
  /** What the learner practises for; empty before onboarding. */
  goals: readonly LearningGoal[];
  /** Voice and speed of the partner's speech (feature 002 profile). */
  preferredVoice: VoiceId;
  speechRate: SpeechRate;
  /** Opt-in: keep the learner's recordings for 30 days (data-model.md Message.audio_key). */
  saveRecordings: boolean;
  /** Feature 012: how the partner's corrections are shown, read on every turn (Balanced if unset). */
  correctionMode: CorrectionMode;
  /** Feature 016: only a "yes" counts, so false while the learner was not asked. */
  memoryEnabled: boolean;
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
    const { profile } = me.data;
    return {
      cefrLevel: profile.cefrLevel ?? FALLBACK_LEVEL,
      goals: profile.goals,
      preferredVoice: profile.preferredVoice,
      speechRate: profile.speechRate,
      saveRecordings: profile.saveRecordings,
      correctionMode: profile.correctionMode,
      memoryEnabled: profile.memoryEnabled ?? false,
    };
  }
}

function unavailable(): ApiException {
  return new ApiException(
    503,
    ERROR_CODES.UPSTREAM_UNAVAILABLE,
    'Could not read the learner profile, please try again',
  );
}
