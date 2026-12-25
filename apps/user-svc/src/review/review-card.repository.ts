import { randomUUID } from 'node:crypto';

import { ROUTING_KEYS } from '@echo-lingo/contracts';
import type { ReviewGroup, ReviewItem, ReviewKind, ReviewRating } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client';
import type { ReviewCard as PrismaReviewCardRow } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';

import type { CardMemoryState } from './review-scheduler';

export interface ReviewCardRecord extends CardMemoryState {
  id: string;
  userId: string;
  itemKey: string;
  kind: ReviewKind;
  itemGroup: ReviewGroup;
  prompt: string;
  answer: string;
  example: string | null;
  sourceSessionId: string;
  removedAt: Date | null;
  createdAt: Date;
}

export interface ReviewLogRecord {
  id: string;
  cardId: string;
  userId: string;
  rating: ReviewRating;
  stateBefore: number;
  dueBefore: Date;
  matched: boolean | null;
  stabilityAfter: number;
  difficultyAfter: number;
  scheduledDaysAfter: number;
  reviewedAt: Date;
}

export interface CreateMissingResult {
  outcome: 'created' | 'duplicate' | 'skipped';
  createdCount: number;
}

export interface ReviewCounts {
  dueNow: number;
  newCards: number;
  total: number;
  nextDue: Date | null;
}

export interface RetentionStats {
  total: number;
  passed: number;
}

export interface ApplyRatingInput {
  userId: string;
  cardId: string;
  expectedReps: number;
  rating: ReviewRating;
  matched: boolean | null;
  now: Date;
  schedule: (card: CardMemoryState) => CardMemoryState;
}

export type ApplyRatingOutcome =
  | { outcome: 'applied'; card: ReviewCardRecord }
  | { outcome: 'missing' }
  | { outcome: 'conflict'; card: ReviewCardRecord };

/**
 * Repository pattern (https://martinfowler.com/eaaCatalog/repository.html): persistence port
 * for FSRS flashcards and review logs owned by `user-svc`.
 */
export abstract class ReviewCardRepository {
  abstract createMissing(
    eventId: string,
    userId: string,
    sourceSessionId: string,
    items: readonly ReviewItem[],
    now?: Date,
  ): Promise<CreateMissingResult>;

  abstract findDue(userId: string, now: Date, limit: number): Promise<ReviewCardRecord[]>;
  abstract findNew(userId: string, limit: number): Promise<ReviewCardRecord[]>;
  abstract counts(userId: string, now: Date): Promise<ReviewCounts>;
  abstract applyRating(input: ApplyRatingInput): Promise<ApplyRatingOutcome>;
  abstract softRemove(userId: string, cardId: string, now?: Date): Promise<boolean>;
  abstract retentionSince(userId: string, since: Date): Promise<RetentionStats>;
  abstract newShownSince(userId: string, since: Date): Promise<number>;
  abstract reviewedSince(userId: string, since: Date): Promise<number>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FOREIGN_KEY_VIOLATION = '23503';

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

function learnerIsGone(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const meta = error.meta as { code?: string; driverAdapterError?: { cause?: { kind?: string } } };
  return (
    error.code === 'P2003' ||
    meta?.code === FOREIGN_KEY_VIOLATION ||
    meta?.driverAdapterError?.cause?.kind === 'ForeignKeyConstraintViolation' ||
    /foreign key|23503/i.test(error.message)
  );
}

function toRecord(row: PrismaReviewCardRow): ReviewCardRecord {
  return {
    id: row.id,
    userId: row.userId,
    itemKey: row.itemKey,
    kind: row.kind as ReviewKind,
    itemGroup: row.itemGroup as ReviewGroup,
    prompt: row.prompt,
    answer: row.answer,
    example: row.example,
    sourceSessionId: row.sourceSessionId,
    state: row.state,
    due: row.due,
    stability: row.stability,
    difficulty: row.difficulty,
    scheduledDays: row.scheduledDays,
    learningSteps: row.learningSteps,
    reps: row.reps,
    lapses: row.lapses,
    lastReview: row.lastReview,
    removedAt: row.removedAt,
    createdAt: row.createdAt,
  };
}

function toMemoryState(row: PrismaReviewCardRow): CardMemoryState {
  return {
    state: row.state,
    due: row.due,
    stability: row.stability,
    difficulty: row.difficulty,
    scheduledDays: row.scheduledDays,
    learningSteps: row.learningSteps,
    reps: row.reps,
    lapses: row.lapses,
    lastReview: row.lastReview,
  };
}

/** Adapter pattern (https://refactoring.guru/design-patterns/adapter): Prisma `ReviewCardRepository`. */
@Injectable()
export class PrismaReviewCardRepository extends ReviewCardRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async createMissing(
    eventId: string,
    userId: string,
    sourceSessionId: string,
    items: readonly ReviewItem[],
    now = new Date(),
  ): Promise<CreateMissingResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const marked = await tx.processedEvent.createMany({
          data: [{ eventId, type: ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY }],
          skipDuplicates: true,
        });
        if (marked.count === 0) return { outcome: 'duplicate', createdCount: 0 };
        if (items.length === 0) return { outcome: 'created', createdCount: 0 };
        const result = await tx.reviewCard.createMany({
          data: items.map((item) => ({
            id: randomUUID(),
            userId,
            itemKey: item.itemKey,
            kind: item.kind,
            itemGroup: item.group,
            prompt: item.prompt,
            answer: item.answer,
            example: item.example ?? null,
            sourceSessionId,
            state: 0,
            due: now,
            createdAt: now,
          })),
          skipDuplicates: true,
        });
        return { outcome: 'created', createdCount: result.count };
      });
    } catch (error) {
      if (learnerIsGone(error)) return { outcome: 'skipped', createdCount: 0 };
      throw error;
    }
  }

  async findDue(userId: string, now: Date, limit: number): Promise<ReviewCardRecord[]> {
    if (limit <= 0) return [];
    const rows = await this.prisma.reviewCard.findMany({
      where: { userId, removedAt: null, state: { not: 0 }, due: { lte: now } },
      orderBy: [{ due: 'asc' }, { createdAt: 'asc' }],
      take: limit,
    });
    return rows.map(toRecord);
  }

  async findNew(userId: string, limit: number): Promise<ReviewCardRecord[]> {
    if (limit <= 0) return [];
    const rows = await this.prisma.reviewCard.findMany({
      where: { userId, removedAt: null, state: 0 },
      orderBy: [{ createdAt: 'asc' }],
      take: limit,
    });
    return rows.map(toRecord);
  }

  async counts(userId: string, now: Date): Promise<ReviewCounts> {
    const [dueNow, newCards, total, earliest] = await this.prisma.$transaction(
      async (tx) => [
        await tx.reviewCard.count({
          where: { userId, removedAt: null, state: { not: 0 }, due: { lte: now } },
        }),
        await tx.reviewCard.count({ where: { userId, removedAt: null, state: 0 } }),
        await tx.reviewCard.count({ where: { userId, removedAt: null } }),
        await tx.reviewCard.findFirst({
          where: { userId, removedAt: null, due: { gt: now } },
          orderBy: { due: 'asc' },
          select: { due: true },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { dueNow, newCards, total, nextDue: earliest?.due ?? null };
  }

  applyRating(input: ApplyRatingInput): Promise<ApplyRatingOutcome> {
    if (!isUuid(input.cardId) || !isUuid(input.userId)) {
      return Promise.resolve({ outcome: 'missing' });
    }
    return this.prisma.$transaction((tx) => this.applyRatingInTx(tx, input));
  }

  private async applyRatingInTx(
    tx: Prisma.TransactionClient,
    input: ApplyRatingInput,
  ): Promise<ApplyRatingOutcome> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM review_cards
      WHERE id = ${input.cardId}::uuid
        AND user_id = ${input.userId}::uuid
        AND removed_at IS NULL
      FOR UPDATE`;
    if (locked.length === 0) return { outcome: 'missing' };

    const row = await tx.reviewCard.findUnique({ where: { id: input.cardId } });
    if (!row || row.userId !== input.userId || row.removedAt !== null) {
      return { outcome: 'missing' };
    }
    if (row.reps !== input.expectedReps) {
      return { outcome: 'conflict', card: toRecord(row) };
    }

    const next = input.schedule(toMemoryState(row));
    const updated = await tx.reviewCard.update({ where: { id: row.id }, data: { ...next } });
    await tx.reviewLog.create({
      data: {
        id: randomUUID(),
        cardId: row.id,
        userId: input.userId,
        rating: input.rating,
        stateBefore: row.state,
        dueBefore: row.due,
        matched: input.matched,
        stabilityAfter: next.stability,
        difficultyAfter: next.difficulty,
        scheduledDaysAfter: next.scheduledDays,
        reviewedAt: input.now,
      },
    });
    return { outcome: 'applied', card: toRecord(updated) };
  }

  async softRemove(userId: string, cardId: string, now = new Date()): Promise<boolean> {
    if (!isUuid(cardId) || !isUuid(userId)) return false;
    const existing = await this.prisma.reviewCard.findFirst({
      where: { id: cardId, userId },
      select: { id: true, removedAt: true },
    });
    if (!existing) return false;
    if (!existing.removedAt) {
      await this.prisma.reviewCard.updateMany({
        where: { id: cardId, userId, removedAt: null },
        data: { removedAt: now },
      });
    }
    return true;
  }

  async retentionSince(userId: string, since: Date): Promise<RetentionStats> {
    const [total, passed] = await this.prisma.$transaction(
      async (tx) => [
        await tx.reviewLog.count({ where: { userId, reviewedAt: { gte: since } } }),
        await tx.reviewLog.count({
          where: { userId, reviewedAt: { gte: since }, rating: { gt: 1 } },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { total, passed };
  }

  newShownSince(userId: string, since: Date): Promise<number> {
    return this.prisma.reviewLog.count({
      where: { userId, stateBefore: 0, reviewedAt: { gte: since } },
    });
  }

  reviewedSince(userId: string, since: Date): Promise<number> {
    return this.prisma.reviewLog.count({
      where: { userId, reviewedAt: { gte: since } },
    });
  }
}
