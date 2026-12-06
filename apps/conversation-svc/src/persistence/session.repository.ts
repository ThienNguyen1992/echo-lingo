import type { CefrLevel, ConversationMode } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client';

import { PrismaService } from './prisma.service';
import type { SessionRecord } from './records';

export interface NewSession {
  userId: string;
  mode: ConversationMode;
  cefrLevel: CefrLevel;
  promptVersion: string;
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

/** Adapter pattern: SessionRepository on the Prisma client. */
@Injectable()
export class PrismaSessionRepository extends SessionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  create(session: NewSession): Promise<SessionRecord> {
    return this.prisma.session.create({ data: session });
  }

  findOwned(id: string, userId: string): Promise<SessionRecord | null> {
    return this.prisma.session.findFirst({ where: { id, userId } });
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
    return { items, total };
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
      const current = await tx.session.findFirst({ where: { id, userId } });
      if (!current) return null;
      if (current.status === 'ended') return { session: current, ended: false };
      // Conditional update: of two concurrent calls, PostgreSQL lets only one see `open`.
      const { count } = await tx.session.updateMany({
        where: { id, status: 'open' },
        data: { status: 'ended', endedAt, durationSec: durationSec(current.startedAt, endedAt) },
      });
      const session = await tx.session.findUniqueOrThrow({ where: { id } });
      if (count === 0) return { session, ended: false };
      const { eventId, type, envelope } = event(session);
      await tx.outboxEvent.create({
        data: { eventId, type, envelope: envelope as Prisma.InputJsonValue },
      });
      return { session, ended: true };
    });
  }
}
