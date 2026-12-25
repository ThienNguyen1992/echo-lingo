import {
  CONVERSATION_ERROR_CODES,
  WEAKNESS_HINTS_VI,
  WEAKNESS_LIMITS,
  WEAKNESS_NAMES_VI,
} from '@echo-lingo/contracts';
import type {
  PracticePreview,
  SessionDetail,
  StartWeaknessPracticeRequest,
  TopicLevel,
  WeaknessKey,
  WeaknessProfile,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable, Logger } from '@nestjs/common';

import { LearnerProfileClient } from '../learners/learner-profile.client';
import { LLM_ERROR_MESSAGES } from '../llm/llm-error-code';
import { Clock } from '../mc/clock';
import { SessionStarter } from '../sessions/session-starter.service';
import { SessionsService } from '../sessions/sessions.service';
import { GenerationLimit } from '../topics/generation-limit';
import { TopicGenerator } from '../topics/topic-generator';
import { TopicsService } from '../topics/topics.service';

import { evidenceFor, focusKeys, pronunciationItems, requestLine } from './practice-plan';
import { ReviewWordsClient } from './review-words.client';
import { calculateWeaknesses } from './weakness-calculator';
import { WeaknessHistoryRepository } from './weakness-history.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A second start inside this time gets the session already made (research R9, FR-019). */
export const PRACTICE_REPEAT_MS = 60_000;

export interface PracticeStart {
  session: SessionDetail;
  /** False when the session was already there: a double tap or a second tab. */
  created: boolean;
}

/**
 * Facade pattern (https://refactoring.guru/design-patterns/facade): one entry point for the
 * weakness feature, over the history, the pure calculator, the topic generator and the sessions.
 * Only `start` uses a model: the list and the preview never do, so a model outage hides neither
 * (FR-010).
 */
@Injectable()
export class WeaknessPracticeService {
  private readonly logger = new Logger(WeaknessPracticeService.name);
  /** Starts under way, by learner. One process only; the known limit of research R9. */
  private readonly starting = new Map<string, Promise<PracticeStart>>();

  constructor(
    private readonly history: WeaknessHistoryRepository,
    private readonly clock: Clock,
    private readonly reviewWords: ReviewWordsClient,
    private readonly learners: LearnerProfileClient,
    private readonly limit: GenerationLimit,
    private readonly generator: TopicGenerator,
    private readonly topics: TopicsService,
    private readonly sessions: SessionsService,
    private readonly starter: SessionStarter,
  ) {}

  /** The learner's weaknesses, or the empty state saying how many more sessions are needed. */
  async list(userId: string): Promise<WeaknessProfile> {
    const profile = await this.profile(userId);
    // Counts only, here and below: a learner sentence or word never reaches a log (FR-028).
    this.logger.log(
      `weaknesses=${profile.weaknesses.length} improved=${profile.improved.length} history=${profile.historySize}`,
    );
    return profile;
  }

  /** What a practice session would work on; nothing is created and no model is called (FR-013). */
  async preview(userId: string): Promise<PracticePreview> {
    const { weaknesses } = await this.profile(userId);
    const focus = focusKeys(weaknesses);
    const canStart = focus.length > 0;
    const reviewWords = canStart ? await this.reviewWords.words(userId) : [];
    const pronunciation = pronunciationItems(weaknesses);
    this.logger.log(
      `practice preview focus=${focus.join(',') || 'none'} words=${reviewWords.length} pronunciation=${pronunciation.length}`,
    );
    return {
      canStart,
      focus: focus.map((key) => ({
        key,
        nameVi: WEAKNESS_NAMES_VI[key],
        hintVi: WEAKNESS_HINTS_VI[key],
      })),
      reviewWords,
      pronunciation,
    };
  }

  /**
   * Makes one topic and one conversation from the top weak points (FR-014). Concurrent calls share
   * one result and a repeat inside a minute gets the same conversation (FR-019).
   */
  async start(userId: string, request: StartWeaknessPracticeRequest): Promise<PracticeStart> {
    const running = this.starting.get(userId);
    if (running) return { ...(await running), created: false };
    const start = this.startOnce(userId, request).finally(() => this.starting.delete(userId));
    this.starting.set(userId, start);
    return start;
  }

  private async startOnce(
    userId: string,
    { lengthMin }: StartWeaknessPracticeRequest,
  ): Promise<PracticeStart> {
    const since = new Date(this.clock.now().getTime() - PRACTICE_REPEAT_MS);
    const recent = await this.sessions.findRecentPractice(userId, since);
    if (recent) {
      this.logger.log('practice start reused=true');
      return { session: recent, created: false };
    }

    const { weaknesses } = await this.profile(userId);
    const focus = focusKeys(weaknesses);
    if (focus.length === 0) {
      const code = CONVERSATION_ERROR_CODES.NO_WEAKNESS;
      throw new ApiException(409, code, LLM_ERROR_MESSAGES[code]);
    }
    // Read first what can fail without a model, so an outage there does not use up the daily limit.
    const [level, reviewWords] = await Promise.all([
      this.topicLevel(userId),
      this.reviewWords.words(userId),
    ]);
    await this.limit.consume(userId);
    const draft = await this.generator.generateForWeakness({
      level,
      weaknesses: focus,
      evidence: evidenceFor(focus, weaknesses),
      reviewWords,
    });
    const topic = await this.topics.saveGenerated(userId, draft, requestLine(focus));
    const session = await this.createSession(userId, topic.id, focus, lengthMin);
    this.logger.log(
      `practice start reused=false focus=${focus.join(',')} words=${reviewWords.length}`,
    );
    return { session, created: true };
  }

  /** The practice conversation; if it cannot be made its topic goes too, so nothing half-made stays (FR-020). */
  private async createSession(
    userId: string,
    topicId: string,
    weaknessFocus: WeaknessKey[],
    lengthMin: StartWeaknessPracticeRequest['lengthMin'],
  ): Promise<SessionDetail> {
    try {
      return await this.starter.create(
        userId,
        { mode: 'custom', topicId, lengthMin },
        { weaknessFocus },
      );
    } catch (error) {
      await this.topics
        .deleteOwn(userId, topicId)
        .catch(() => this.logger.warn(`practice topic ${topicId} could not be removed`));
      throw error;
    }
  }

  private async profile(userId: string): Promise<WeaknessProfile> {
    const now = this.clock.now();
    const sessions = await this.history.load(userId, {
      since: new Date(now.getTime() - WEAKNESS_LIMITS.historyDays * DAY_MS),
      take: WEAKNESS_LIMITS.maxHistorySessions,
    });
    return calculateWeaknesses({ sessions, now });
  }

  /** Topics go up to C1, so a C2 learner gets a C1 topic. */
  private async topicLevel(userId: string): Promise<TopicLevel> {
    const level = await this.learners.level(userId);
    return level === 'C2' ? 'C1' : level;
  }
}
