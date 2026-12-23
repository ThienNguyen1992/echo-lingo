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
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import { ImageFinder } from '../images/image-finder';
import { FIRST_STEP } from '../images/image-step';
import { chooseTheme } from '../images/image-themes';
import { OpeningPictureFinder } from '../images/opening-picture';
import type { OpeningPicture } from '../images/opening-picture';
import { LearnerProfileClient } from '../learners/learner-profile.client';
import type { LearnerProfile } from '../learners/learner-profile.client';
import { llmErrorCode } from '../llm/llm-error-code';
import { collectText, LlmError, LlmProvider } from '../llm/llm-provider';
import { Clock } from '../mc/clock';
import { roleFor } from '../mc/role-rule';
import { MemoryRepository } from '../memory/memory.repository';
import type { FoundMemory } from '../memory/memory.repository';
import type { ConversationModeStrategy, ModeContext } from '../modes/conversation-mode.strategy';
import { ConversationModeRegistry } from '../modes/mode.registry';
import { MessageImageRepository, newStockImage } from '../persistence/message-image.repository';
import { MessageRepository } from '../persistence/message.repository';
import type { MessageImageRecord, SessionRecord, TopicRecord } from '../persistence/records';
import { SessionRepository } from '../persistence/session.repository';
import type { NewSessionPlan } from '../persistence/session.repository';
import { PromptBuilder } from '../prompts/prompt-builder';
import { PromptBundle } from '../prompts/prompt-bundle';
import { toSnapshot } from '../topics/topic-view';
import { TopicsService } from '../topics/topics.service';

import { toDetail } from './session-view';

/** FR-001: time the partner has to write the opener before the session starts without one. */
export const OPENER_BUDGET_MS = 15_000;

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
  private readonly logger = new Logger(SessionStarter.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly messages: MessageRepository,
    private readonly modes: ConversationModeRegistry,
    private readonly learners: LearnerProfileClient,
    private readonly bundle: PromptBundle,
    private readonly llm: LlmProvider,
    private readonly topics: TopicsService,
    private readonly imageCards: MessageImageRepository,
    private readonly openings: OpeningPictureFinder,
    private readonly finder: ImageFinder,
    private readonly clock: Clock,
    private readonly memories: MemoryRepository,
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
    const topic = 'topicId' in request ? await this.topicFor(userId, request) : null;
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
      plan: newPlan(request, topicSnapshot, startedAt),
      ...(topic && topicSnapshot ? { topicId: topic.id, topicSnapshot } : {}),
      ...(imageTheme ? { imageTheme } : {}),
    });
    // Feature 007 (research R9): a mode that opens with a picture gets one the server chose.
    const wantsPicture = strategy.opensWithPicture && imageTheme !== null && imageTheme !== 'own';
    const opening = wantsPicture ? await this.openings.find(session.id, userId, imageTheme) : null;
    const context = openerContext(session, strategy, opening);
    context.memories = await this.openingMemory(userId, learner, strategy);
    return this.writeOpener(session, strategy, context, opening);
  }

  /** Asks the partner for the opener and stores it; a model failure still starts the session (FR-001). */
  private async writeOpener(
    session: SessionRecord,
    strategy: ConversationModeStrategy,
    context: ModeContext,
    opening: OpeningPicture | null,
  ): Promise<SessionDetail> {
    const signal = AbortSignal.timeout(OPENER_BUDGET_MS);
    try {
      const text = await collectText(
        this.llm.streamChat(
          {
            purpose: 'opener',
            systemInstruction: PromptBuilder.standard(
              this.bundle,
              session.cefrLevel,
              strategy,
              context,
              undefined,
              undefined,
              session.plan ? { role: session.plan.partnerRole, stage: 'greeting' } : undefined,
            ),
            history: [],
            instruction: strategy.openingInstruction(context),
            ...(opening ? { pictures: opening.pictures } : {}),
          },
          signal,
        ),
      );
      if (signal.aborted || !text) throw new LlmError('unavailable', 'opener timed out or empty');
      const opener = await this.messages.append(session.id, {
        author: 'partner',
        content: text,
        state: 'complete',
        imageStep: strategy.usesImageSteps ? 1 : null,
      });
      const images = opening ? await this.saveOpening(opener.id, opening) : new Map();
      return toDetail(session, [opener], [], new Map(), new Map(), images, this.clock.now());
    } catch (error) {
      const code = llmErrorCode(error);
      this.logger.warn(`opener failed for session ${session.id}: ${code}`);
      return {
        ...toDetail(session, [], [], new Map(), new Map(), new Map(), this.clock.now()),
        openerError: code,
      };
    }
  }

  /** Feature 016 (FR-009): one memory to open with, a different one each time; none is today's opener. */
  private async openingMemory(
    userId: string,
    { memoryEnabled }: LearnerProfile,
    strategy: ConversationModeStrategy,
  ): Promise<FoundMemory[] | undefined> {
    // A mode that opens with a picture has its subject already.
    if (!memoryEnabled || !strategy.usesMemory || strategy.opensWithPicture) return undefined;
    try {
      const memory = await this.memories.longestUnused(userId);
      if (!memory) return undefined;
      await this.memories.markUsed(userId, [memory.id], this.clock.now());
      return [memory];
    } catch (error) {
      const reason = error instanceof Error ? error.name : typeof error;
      this.logger.warn(`no memory for the opener: ${reason}`);
      return undefined;
    }
  }

  /** What the learner chose becomes the theme saved on the session; a surprise avoids the last one (R9). */
  private async themeOf(userId: string, choice: ImageThemeChoice): Promise<ImageStoredTheme> {
    return chooseTheme(
      choice,
      choice === 'surprise' ? await this.sessions.lastImageTheme(userId) : null,
    );
  }

  /** The opening photo is saved under the opener with the id its bytes were kept under, and Unsplash is told. */
  private async saveOpening(
    messageId: string,
    opening: OpeningPicture,
  ): Promise<Map<string, MessageImageRecord[]>> {
    const saved = await this.imageCards.saveAll([newStockImage(messageId, 0, opening)]);
    const { reportUrl } = opening.photo;
    if (reportUrl) void this.finder.report(reportUrl).catch(() => undefined);
    return new Map([[messageId, saved]]);
  }

  /** The visible topic of a topic request; its kind must fit the mode (library ⇔ `topic`). */
  private async topicFor(
    userId: string,
    request: Extract<CreateSessionRequest, { topicId: string }>,
  ): Promise<TopicRecord> {
    const topic = await this.topics.requireVisible(userId, request.topicId);
    const expected = request.mode === 'topic' ? 'library' : 'own';
    if (topic.kind !== expected) {
      throw new ApiException(
        400,
        ERROR_CODES.VALIDATION_FAILED,
        `Mode "${request.mode}" needs a ${expected} topic`,
      );
    }
    return topic;
  }
}

/** Feature 009: every new session is guided; an Image talk starts with its warm-up skipped (R13). */
function newPlan(
  request: CreateSessionRequest,
  topic: TopicSnapshot | null,
  startedAt: Date,
): NewSessionPlan {
  return {
    lengthMin: request.lengthMin ?? DEFAULT_SESSION_LENGTH_MIN,
    partnerRole: roleFor(request.mode, topic?.scenario),
    stageStartedAt: startedAt,
    warmupSkipped: request.mode === 'image',
  };
}

/** How an Image talk opens: with the photo that was found, inviting the learner's own, or saying none was found. */
function openerKind(
  theme: ImageStoredTheme | null,
  opening: OpeningPicture | null,
): 'picture' | 'none' | 'own' {
  if (theme === 'own') return 'own';
  return opening ? 'picture' : 'none';
}

/** What the mode may use to write the opener: the level, the topic, and for a picture talk how it opens. */
function openerContext(
  session: SessionRecord,
  strategy: ConversationModeStrategy,
  opening: OpeningPicture | null,
): ModeContext {
  return {
    level: session.cefrLevel,
    topic: session.topicSnapshot,
    ...(strategy.opensWithPicture
      ? { opener: openerKind(session.imageTheme, opening), hasPicture: opening !== null }
      : {}),
    ...(strategy.usesImageSteps ? { imageStep: FIRST_STEP } : {}),
  };
}
