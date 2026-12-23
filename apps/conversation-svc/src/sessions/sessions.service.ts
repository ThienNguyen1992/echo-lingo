import {
  CONVERSATION_ERROR_CODES,
  createEnvelope,
  ERROR_CODES,
  ROUTING_KEYS,
  SESSION_PAGE_SIZE,
  Uuid,
} from '@echo-lingo/contracts';
import type {
  SessionDetail,
  SessionPage,
  SessionSummary,
  SkipWarmupResult,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { OutboxRelay } from '@echo-lingo/nest-common/messaging';
import { Injectable, Logger } from '@nestjs/common';

import { PictureMemory } from '../images/picture-memory';
import { Clock } from '../mc/clock';
import { McPlanService } from '../mc/mc-plan.service';
import { toSessionPlan } from '../mc/mc-planner';
import { MessageImageRepository } from '../persistence/message-image.repository';
import { MessageVideoRepository } from '../persistence/message-video.repository';
import { MessageRepository } from '../persistence/message.repository';
import { MistakeRepository } from '../persistence/mistake.repository';
import type { SessionPlanRecord, SessionRecord } from '../persistence/records';
import { SessionRepository } from '../persistence/session.repository';
import type { PlanChange, PlanCursor } from '../persistence/session.repository';
import { WordUseRepository } from '../vocabulary/word-use.repository';

import { toDetail, toSummary } from './session-view';

/** Reading, moving along and ending conversations; `SessionStarter` starts them (contracts/conversation-api.md "REST"). */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly messages: MessageRepository,
    private readonly relay: OutboxRelay,
    private readonly wordUses: WordUseRepository,
    private readonly mistakes: MistakeRepository,
    private readonly videoCards: MessageVideoRepository,
    private readonly imageCards: MessageImageRepository,
    private readonly pictures: PictureMemory,
    private readonly clock: Clock,
    private readonly plans: McPlanService,
  ) {}

  /** Feature 014: the open practice session the learner started at or after `since`, if any (R9). */
  async findRecentPractice(userId: string, since: Date): Promise<SessionDetail | null> {
    const session = await this.sessions.findRecentPractice(userId, since);
    return session ? this.get(userId, session.id) : null;
  }

  /** The learner's own conversations, newest first, 20 per page (FR-019). */
  async list(userId: string, page: number): Promise<SessionPage> {
    const { items, total } = await this.sessions.listOwned(userId, {
      skip: (page - 1) * SESSION_PAGE_SIZE,
      take: SESSION_PAGE_SIZE,
    });
    const topicIds = items.filter((s) => s.topicSnapshot !== null).map((s) => s.id);
    const counts = await this.wordUses.countBySessions(topicIds);
    return {
      items: items.map((s) => toSummary(s, counts.get(s.id) ?? 0)),
      page,
      pageSize: SESSION_PAGE_SIZE,
      total,
    };
  }

  async get(userId: string, id: string): Promise<SessionDetail> {
    const session = await this.requireOwned(userId, id);
    const [messages, uses] = await Promise.all([
      this.messages.listBySession(session.id),
      session.topicSnapshot ? this.wordUses.listBySession(session.id) : Promise.resolve([]),
    ]);
    // Feature 012: the cards shown for each learner message, so a reload still has them.
    const learnerIds = messages.filter((m) => m.author === 'learner').map((m) => m.id);
    const mistakes = await this.mistakes.cardsOfMessages(learnerIds);
    // Feature 006: the video cards of each partner message come back with the session.
    const partnerIds = messages.filter((m) => m.author === 'partner').map((m) => m.id);
    const videos = await this.videoCards.cardsOfMessages(partnerIds);
    // Feature 007: the pictures under each partner message, and the mark of a learner's own photo, come back too.
    const images = await this.imageCards.cardsOfMessages(messages.map((m) => m.id));
    const now = this.clock.now();
    const detail = toDetail(session, now, { messages, wordUses: uses, mistakes, videos, images });
    // Feature 009: from the closing on, the plan also carries the sentence to practise next.
    return { ...detail, plan: await this.plans.view(session, now) };
  }

  /**
   * "Bỏ qua khởi động" (feature 009, FR-004): marks the warm-up skipped. In the greeting the first
   * turn then goes straight to the main stage; in the warm-up the stage becomes main at once.
   * Harmless to repeat; a session from before the plan has no stages (409 MC_NOT_ACTIVE).
   */
  async skipWarmup(userId: string, id: string): Promise<SkipWarmupResult> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const session = await this.requireOwned(userId, id);
      if (session.status === 'ended') {
        throw new ApiException(
          409,
          CONVERSATION_ERROR_CODES.SESSION_ENDED,
          'This conversation has ended',
        );
      }
      const plan = session.plan;
      if (!plan) {
        throw new ApiException(
          409,
          CONVERSATION_ERROR_CODES.MC_NOT_ACTIVE,
          'This conversation has no stages',
        );
      }
      const now = this.clock.now();
      const skip = skipWarmupChange(plan, now);
      if (!skip) return { plan: this.planOf(session, now) };
      if (await this.sessions.advancePlan(id, skip.cursor, skip.change)) {
        this.logger.log(`warm-up skipped in session ${id}: ${plan.stage} -> ${skip.change.stage}`);
      }
      // Whoever won the race, the answer is the plan as it stands now.
      const current = await this.requireOwned(userId, id);
      if (current.plan?.warmupSkipped) return { plan: this.planOf(current, this.clock.now()) };
    }
    throw new ApiException(409, CONVERSATION_ERROR_CODES.MC_NOT_ACTIVE, 'The plan keeps changing');
  }

  private planOf(session: SessionRecord, now: Date): SkipWarmupResult['plan'] {
    const plan = toSessionPlan(session, now);
    if (!plan) throw new Error('a session with a plan has a plan view');
    return plan;
  }

  /**
   * Ends the learner's session once (FR-018): status, end time and duration are saved together
   * with the `session.ended` event (Transactional Outbox, R10), then the relay is kicked. Ending
   * an ended session returns the same summary and writes no second event.
   */
  async end(userId: string, id: string, requestId?: string): Promise<SessionSummary> {
    await this.requireOwned(userId, id);
    const endedAt = this.clock.now();
    const result = await this.sessions.end(id, userId, endedAt, (session) => {
      const envelope = createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        {
          userId: session.userId,
          sessionId: session.id,
          mode: session.mode,
          durationSec: session.durationSec ?? 0,
          turnCount: session.turnCount,
        },
        { requestId, occurredAt: endedAt },
      );
      return { eventId: envelope.eventId, type: envelope.type, envelope };
    });
    if (!result) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
    this.pictures.forgetSession(id); // a photo of the learner is kept for the conversation only (SD-15)
    if (result.ended) void this.relay.kick();
    const used = result.session.topicSnapshot
      ? ((await this.wordUses.countBySessions([result.session.id])).get(result.session.id) ?? 0)
      : 0;
    return toSummary(result.session, used);
  }

  /** The learner's own session; a missing, foreign or malformed id is the same 404 (FR-024). */
  async requireOwned(userId: string, id: string): Promise<SessionRecord> {
    const session = Uuid.safeParse(id).success ? await this.sessions.findOwned(id, userId) : null;
    if (!session) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
    return session;
  }
}

/**
 * What "skip the warm-up" changes: in the greeting only the mark, in the warm-up the stage becomes
 * main at once; null when there is nothing to skip (already skipped, or past the warm-up).
 */
function skipWarmupChange(
  plan: SessionPlanRecord,
  now: Date,
): { cursor: PlanCursor; change: PlanChange } | null {
  if (plan.warmupSkipped) return null;
  const cursor = { stage: plan.stage, stageTurns: plan.stageTurns };
  if (plan.stage === 'greeting') return { cursor, change: { ...cursor, warmupSkipped: true } };
  if (plan.stage !== 'warmup') return null;
  const change = {
    stage: 'main' as const,
    stageTurns: 0,
    stageStartedAt: now,
    warmupSkipped: true,
  };
  return { cursor, change };
}
