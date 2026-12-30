import { MC_STAGES } from '@echo-lingo/contracts';
import type {
  CefrLevel,
  ConversationMode,
  ImageStoredTheme,
  McStage,
  PartnerRole,
  SessionLengthMin,
  TopicSnapshot,
  WeaknessKey,
} from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client';
import { DbNull } from '../generated/prisma/internal/prismaNamespace';

import { PrismaService } from './prisma.service';
import type { SessionPlanRecord, SessionRecord } from './records';

export interface NewSession {
  userId: string;
  mode: ConversationMode;
  cefrLevel: CefrLevel;
  promptVersion: string;
  /** Feature 005: the topic and its copy, for topic and own-topic conversations only. */
  topicId?: string | null;
  topicSnapshot?: TopicSnapshot | null;
  /** Feature 009: the start time, so the countdown and the stage rules read one clock. */
  startedAt?: Date;
  /** Feature 007: the theme of an Image talk (a surprise is already the theme it became). */
  imageTheme?: ImageStoredTheme | null;
  /** Feature 014: the 1-2 weak points a practice session was made for; absent for any other session. */
  weaknessFocus?: WeaknessKey[];
  /** Feature 009: the plan the session starts with; absent only for sessions that are not guided. */
  plan?: NewSessionPlan | null;
}

/** Feature 009: what a new session's plan starts as (the stage is always `greeting`). */
export interface NewSessionPlan {
  lengthMin: SessionLengthMin;
  partnerRole: PartnerRole;
  stageStartedAt: Date;
  warmupSkipped: boolean;
}

/** Where a plan stands: the compare-and-set of `advancePlan` is made on these two values. */
export interface PlanCursor {
  stage: McStage;
  stageTurns: number;
}

/** What `advancePlan` writes (`stageStartedAt` only when the stage changes). */
export interface PlanChange extends PlanCursor {
  stageStartedAt?: Date;
  warmupSkipped?: boolean;
}

/** A stage never goes back (data-model.md `Session.mc_stage`); a move to an earlier one is a bug. */
export function assertPlanForward(from: PlanCursor, to: PlanChange): void {
  if (MC_STAGES.indexOf(to.stage) < MC_STAGES.indexOf(from.stage)) {
    throw new Error(`a session plan cannot go back from ${from.stage} to ${to.stage}`);
  }
}

/** An event to write in the same transaction as the change (Transactional Outbox, R10). */
export interface NewOutboxEvent {
  eventId: string;
  type: string;
  envelope: unknown;
}

export interface EndResult {
  session: SessionRecord;
  /** False when the session had already ended: nothing changed and no event was written. */
  ended: boolean;
}

export interface SessionPageRequest {
  skip: number;
  take: number;
}

/**
 * Repository pattern for data-model.md Session. Every read takes the owner's id: a session of
 * another learner is simply not found (FR-024).
 */
export abstract class SessionRepository {
  abstract create(session: NewSession): Promise<SessionRecord>;
  abstract findOwned(id: string, userId: string): Promise<SessionRecord | null>;
  /** Newest first by `startedAt`, with the owner's total count. */
  abstract listOwned(
    userId: string,
    page: SessionPageRequest,
  ): Promise<{ items: SessionRecord[]; total: number }>;
  /** Feature 007: the theme of the learner's newest Image talk, or null when there was none. */
  abstract lastImageTheme(userId: string): Promise<ImageStoredTheme | null>;
  /**
   * The topics the learner has practised: a finished conversation with at least one answered turn, only
   * those finished at or after `since` when it is given.
   */
  abstract practisedTopicIds(userId: string, since?: Date): Promise<string[]>;
  /**
   * Feature 014 (research R9): the learner's newest open weakness practice started at or after
   * `since`, so a repeated start finds the session already made.
   */
  abstract findRecentPractice(userId: string, since: Date): Promise<SessionRecord | null>;
  /** Adds one answered turn; returns the new `turnCount`. */
  abstract incrementTurnCount(id: string): Promise<number>;
  /**
   * Feature 009: moves an open session's plan, only if it still stands at `expected` (compare-and-set:
   * of two writers one wins). False when it lost, the session is ended, or it has no plan.
   */
  abstract advancePlan(id: string, expected: PlanCursor, change: PlanChange): Promise<boolean>;
  /**
   * `open → ended` once (FR-018): sets endedAt and durationSec and writes the event built from the
   * ended session in the same transaction. A second or concurrent call changes nothing and writes
   * no event. `null` when the learner has no such session.
   */
  abstract end(
    id: string,
    userId: string,
    endedAt: Date,
    event: (session: SessionRecord) => NewOutboxEvent,
  ): Promise<EndResult | null>;
}

/** Whole seconds from start to end, never negative (data-model.md Session.duration_sec). */
export function durationSec(startedAt: Date, endedAt: Date): number {
  return Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000));
}

interface PlanColumns {
  lengthMin: number | null;
  partnerRole: string | null;
  mcStage: string | null;
  mcStageTurns: number;
  mcStageStartedAt: Date | null;
  warmupSkipped: boolean;
}

type SessionRow = Omit<SessionRecord, 'topicSnapshot' | 'imageTheme' | 'plan' | 'weaknessFocus'> &
  PlanColumns & {
    topicSnapshot: unknown;
    imageTheme: string | null;
    weaknessFocus: unknown;
  };

/** The plan columns as a plan; all-or-none is guaranteed by a CHECK, so a null stage means no plan. */
function toPlan(row: PlanColumns): SessionPlanRecord | null {
  if (row.lengthMin === null || row.partnerRole === null || row.mcStage === null) return null;
  if (row.mcStageStartedAt === null) return null;
  return {
    lengthMin: row.lengthMin as SessionLengthMin,
    partnerRole: row.partnerRole as PartnerRole,
    stage: row.mcStage as McStage,
    stageTurns: row.mcStageTurns,
    stageStartedAt: row.mcStageStartedAt,
    warmupSkipped: row.warmupSkipped,
  };
}

/** A Prisma row as a record: the JSON snapshot was written from a TopicSnapshot. */
function toRecord(row: SessionRow): SessionRecord {
  const {
    lengthMin,
    partnerRole,
    mcStage,
    mcStageTurns,
    mcStageStartedAt,
    warmupSkipped,
    ...rest
  } = row;
  return {
    ...rest,
    topicSnapshot: (row.topicSnapshot ?? null) as TopicSnapshot | null,
    imageTheme: row.imageTheme as ImageStoredTheme | null,
    plan: toPlan({
      lengthMin,
      partnerRole,
      mcStage,
      mcStageTurns,
      mcStageStartedAt,
      warmupSkipped,
    }),
    weaknessFocus: (row.weaknessFocus ?? null) as WeaknessKey[] | null,
  };
}

/** Adapter pattern: SessionRepository on the Prisma client. */
@Injectable()
export class PrismaSessionRepository extends SessionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create({ topicSnapshot, plan, ...session }: NewSession): Promise<SessionRecord> {
    const row = await this.prisma.session.create({
      data: {
        ...session,
        ...(topicSnapshot ? { topicSnapshot } : {}),
        ...(plan
          ? {
              lengthMin: plan.lengthMin,
              partnerRole: plan.partnerRole,
              mcStage: 'greeting',
              mcStageStartedAt: plan.stageStartedAt,
              warmupSkipped: plan.warmupSkipped,
            }
          : {}),
      },
    });
    return toRecord(row);
  }

  async findOwned(id: string, userId: string): Promise<SessionRecord | null> {
    const row = await this.prisma.session.findFirst({ where: { id, userId } });
    return row ? toRecord(row) : null;
  }

  async listOwned(userId: string, { skip, take }: SessionPageRequest) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.session.findMany({
        where: { userId },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      this.prisma.session.count({ where: { userId } }),
    ]);
    return { items: items.map(toRecord), total };
  }

  async practisedTopicIds(userId: string, since?: Date): Promise<string[]> {
    const rows = await this.prisma.session.findMany({
      where: {
        userId,
        status: 'ended',
        turnCount: { gt: 0 },
        topicId: { not: null },
        ...(since ? { endedAt: { gte: since } } : {}),
      },
      distinct: ['topicId'],
      select: { topicId: true },
    });
    return rows.flatMap(({ topicId }) => topicId ?? []);
  }

  async lastImageTheme(userId: string): Promise<ImageStoredTheme | null> {
    const row = await this.prisma.session.findFirst({
      where: { userId, imageTheme: { not: null } },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      select: { imageTheme: true },
    });
    return (row?.imageTheme as ImageStoredTheme | null | undefined) ?? null;
  }

  async findRecentPractice(userId: string, since: Date): Promise<SessionRecord | null> {
    const row = await this.prisma.session.findFirst({
      where: {
        userId,
        status: 'open',
        startedAt: { gte: since },
        weaknessFocus: { not: DbNull },
      },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    });
    return row ? toRecord(row) : null;
  }

  async incrementTurnCount(id: string): Promise<number> {
    const { turnCount } = await this.prisma.session.update({
      where: { id },
      data: { turnCount: { increment: 1 } },
      select: { turnCount: true },
    });
    return turnCount;
  }

  async advancePlan(id: string, expected: PlanCursor, change: PlanChange): Promise<boolean> {
    assertPlanForward(expected, change);
    const { count } = await this.prisma.session.updateMany({
      where: { id, status: 'open', mcStage: expected.stage, mcStageTurns: expected.stageTurns },
      data: {
        mcStage: change.stage,
        mcStageTurns: change.stageTurns,
        ...(change.stageStartedAt ? { mcStageStartedAt: change.stageStartedAt } : {}),
        ...(change.warmupSkipped === undefined ? {} : { warmupSkipped: change.warmupSkipped }),
      },
    });
    return count > 0;
  }

  end(
    id: string,
    userId: string,
    endedAt: Date,
    event: (session: SessionRecord) => NewOutboxEvent,
  ): Promise<EndResult | null> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.session.findFirst({ where: { id, userId } });
      if (!found) return null;
      const current = toRecord(found);
      if (current.status === 'ended') return { session: current, ended: false };
      // Conditional update: of two concurrent calls, PostgreSQL lets only one see `open`.
      const { count } = await tx.session.updateMany({
        where: { id, status: 'open' },
        data: { status: 'ended', endedAt, durationSec: durationSec(current.startedAt, endedAt) },
      });
      const session = toRecord(await tx.session.findUniqueOrThrow({ where: { id } }));
      if (count === 0) return { session, ended: false };
      const { eventId, type, envelope } = event(session);
      await tx.outboxEvent.create({
        data: { eventId, type, envelope: envelope as Prisma.InputJsonValue },
      });
      return { session, ended: true };
    });
  }
}
