import type {
  CefrLevel,
  ConversationMode,
  ImageStoredTheme,
  TopicSnapshot,
} from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client';

import { PrismaService } from './prisma.service';
import type { SessionRecord } from './records';

export interface NewSession {
  userId: string;
  mode: ConversationMode;
  cefrLevel: CefrLevel;
  promptVersion: string;
  /** Feature 005: the topic and its copy, for topic and own-topic conversations only. */
  topicId?: string | null;
  topicSnapshot?: TopicSnapshot | null;
  /** Feature 007: the theme of an Image talk (a surprise is already the theme it became). */
  imageTheme?: ImageStoredTheme | null;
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
  /** Adds one answered turn; returns the new `turnCount`. */
  abstract incrementTurnCount(id: string): Promise<number>;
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

type SessionRow = Omit<SessionRecord, 'topicSnapshot' | 'imageTheme'> & {
  topicSnapshot: unknown;
  imageTheme: string | null;
};

/** A Prisma row as a record: the JSON snapshot was written from a TopicSnapshot. */
function toRecord(row: SessionRow): SessionRecord {
  return {
    ...row,
    topicSnapshot: (row.topicSnapshot ?? null) as TopicSnapshot | null,
    imageTheme: row.imageTheme as ImageStoredTheme | null,
  };
}

/** Adapter pattern: SessionRepository on the Prisma client. */
@Injectable()
export class PrismaSessionRepository extends SessionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create({ topicSnapshot, ...session }: NewSession): Promise<SessionRecord> {
    const row = await this.prisma.session.create({
      data: { ...session, ...(topicSnapshot ? { topicSnapshot } : {}) },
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

  async lastImageTheme(userId: string): Promise<ImageStoredTheme | null> {
    const row = await this.prisma.session.findFirst({
      where: { userId, imageTheme: { not: null } },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      select: { imageTheme: true },
    });
    return (row?.imageTheme as ImageStoredTheme | null | undefined) ?? null;
  }

  async incrementTurnCount(id: string): Promise<number> {
    const { turnCount } = await this.prisma.session.update({
      where: { id },
      data: { turnCount: { increment: 1 } },
      select: { turnCount: true },
    });
    return turnCount;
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
