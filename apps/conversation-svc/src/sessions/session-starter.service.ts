import {
  DEFAULT_SESSION_LENGTH_MIN,
  ERROR_CODES,
  WEAKNESS_LIMITS,
  WeaknessKey,
} from '@echo-lingo/contracts';
import type {
  CreateSessionRequest,
  ImageStoredTheme,
  ImageThemeChoice,
  SessionDetail,
  TopicSnapshot,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { chooseTheme } from '../images/image-themes';
import { LearnerProfileClient } from '../learners/learner-profile.client';
import { Clock } from '../mc/clock';
import type { ConversationModeStrategy } from '../modes/conversation-mode.strategy';
import { ConversationModeRegistry } from '../modes/mode.registry';
import type { TopicRecord } from '../persistence/records';
import { SessionRepository } from '../persistence/session.repository';
import type { NewSessionPlan } from '../persistence/session.repository';
import { PromptBundle } from '../prompts/prompt-bundle';
import { toSnapshot } from '../topics/topic-view';
import { TopicsService } from '../topics/topics.service';

import { OpenerWriter } from './opener-writer';

/** data-model.md `sessions.weakness_focus`: 1-2 closed names, no duplicates, never a sentence. */
const WeaknessFocus = z
  .array(WeaknessKey)
  .min(1)
  .max(WEAKNESS_LIMITS.maxFocusKeys)
  .refine((keys) => new Set(keys).size === keys.length, 'weakness keys must be different');

/** What only the server can set on a new session; `POST /sessions` never passes it. */
export interface CreateSessionOptions {
  /** Feature 014: the weak points this practice session was made for. */
  weaknessFocus?: WeaknessKey[];
}

function checkedFocus(options?: CreateSessionOptions): WeaknessKey[] | undefined {
  return WeaknessFocus.optional().parse(options?.weaknessFocus);
}

/** Starts conversations: freezes what the session is about, then asks the partner for the opener. */
@Injectable()
export class SessionStarter {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly modes: ConversationModeRegistry,
    private readonly learners: LearnerProfileClient,
    private readonly bundle: PromptBundle,
    private readonly topics: TopicsService,
    private readonly opener: OpenerWriter,
    private readonly clock: Clock,
  ) {}

  /**
   * Freezes the learner's level and the prompt version on the session (and, for a topic, a copy of
   * the topic), then asks the partner for the opener (Message seq 1). If the model fails, the
   * session still starts and the answer carries `openerError`; the learner can write first.
   */
  async create(
    userId: string,
    request: CreateSessionRequest,
    options?: CreateSessionOptions,
  ): Promise<SessionDetail> {
    const weaknessFocus = checkedFocus(options);
    const strategy = this.modes.get(request.mode);
    const learner = await this.learners.profile(userId);
    const topic = 'topicId' in request ? await this.topicFor(userId, request, strategy) : null;
    const imageTheme = 'theme' in request ? await this.themeOf(userId, request.theme) : null;
    const topicSnapshot = topic ? toSnapshot(topic) : null;
    const startedAt = this.clock.now();
    const session = await this.sessions.create({
      userId,
      mode: request.mode,
      cefrLevel: learner.cefrLevel,
      promptVersion: this.bundle.versionFor(request.mode),
      startedAt,
      weaknessFocus,
      plan: newPlan(request, strategy, topicSnapshot, startedAt),
      ...(topic && topicSnapshot ? { topicId: topic.id, topicSnapshot } : {}),
      ...(imageTheme ? { imageTheme } : {}),
    });
    return this.opener.write(session, learner, strategy);
  }

  /** What the learner chose becomes the theme saved on the session; a surprise avoids the last one (R9). */
  private async themeOf(userId: string, choice: ImageThemeChoice): Promise<ImageStoredTheme> {
    return chooseTheme(
      choice,
      choice === 'surprise' ? await this.sessions.lastImageTheme(userId) : null,
    );
  }

  /** The visible topic of a topic request; its kind must fit the mode (library ⇔ `topic`). */
  private async topicFor(
    userId: string,
    request: Extract<CreateSessionRequest, { topicId: string }>,
    { mode, topicKind }: ConversationModeStrategy,
  ): Promise<TopicRecord> {
    const topic = await this.topics.requireVisible(userId, request.topicId);
    if (topic.kind !== topicKind) {
      throw new ApiException(
        400,
        ERROR_CODES.VALIDATION_FAILED,
        `Mode "${mode}" needs a ${topicKind} topic`,
      );
    }
    return topic;
  }
}

/** Feature 009: every new session is guided; one that opens with a picture skips its warm-up (R13). */
function newPlan(
  request: CreateSessionRequest,
  strategy: ConversationModeStrategy,
  topic: TopicSnapshot | null,
  startedAt: Date,
): NewSessionPlan {
  return {
    lengthMin: request.lengthMin ?? DEFAULT_SESSION_LENGTH_MIN,
    partnerRole: strategy.partnerRole(topic?.scenario),
    stageStartedAt: startedAt,
    warmupSkipped: strategy.opensWithPicture,
  };
}
