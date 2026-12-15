import type { MistakeCategory } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { MistakeRecord } from './records';

/** What a turn saves for one mistake (the repository adds `id`, `dismissedAt` and `createdAt`). */
export type NewMistake = Omit<MistakeRecord, 'id' | 'dismissedAt' | 'createdAt'>;

/**
 * Repository pattern (https://refactoring.guru/design-patterns/repository) for data-model.md
 * mistakes (feature 012). Every read and write that comes from a request is filtered by the
 * session's owner, so a learner can never reach another learner's mistakes (FR-020).
 */
export abstract class MistakeRepository {
  /**
   * Saves mistakes; a (message, position) pair that already exists is skipped (a retried turn).
   * Returns the rows that were stored, in the order given.
   */
  abstract saveAll(items: NewMistake[]): Promise<MistakeRecord[]>;
  /** Every mistake of the learner's session: by message, then position. Empty if not theirs. */
  abstract listBySession(userId: string, sessionId: string): Promise<MistakeRecord[]>;
  /** The cards shown, by learner message id (messages without a card are absent). */
  abstract cardsOfMessages(messageIds: string[]): Promise<Map<string, MistakeRecord[]>>;
  /**
   * How many not dismissed mistakes of each category the session had before the message with
   * sequence number `beforeSeq`: what "the same kind of mistake again" counts (research R3).
   */
  abstract countCategoriesBefore(
    sessionId: string,
    beforeSeq: number,
  ): Promise<Map<MistakeCategory, number>>;
  /** Marks a mistake dismissed once; false when it is not in this learner's session. */
  abstract dismiss(
    userId: string,
    sessionId: string,
    mistakeId: string,
    now: Date,
  ): Promise<boolean>;
}

/** Adapter pattern: MistakeRepository on the Prisma client. */
@Injectable()
export class PrismaMistakeRepository extends MistakeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async saveAll(items: NewMistake[]): Promise<MistakeRecord[]> {
    if (items.length === 0) return [];
    const rows = await this.prisma.mistake.createManyAndReturn({
      data: items,
      skipDuplicates: true,
    });
    const byKey = new Map(rows.map((row) => [`${row.messageId}:${row.position}`, row]));
    return items.flatMap((item) => byKey.get(`${item.messageId}:${item.position}`) ?? []);
  }

  listBySession(userId: string, sessionId: string): Promise<MistakeRecord[]> {
    return this.prisma.mistake.findMany({
      where: { sessionId, session: { userId } },
      orderBy: [{ message: { seq: 'asc' } }, { position: 'asc' }],
    });
  }

  async cardsOfMessages(messageIds: string[]): Promise<Map<string, MistakeRecord[]>> {
    const cards = new Map<string, MistakeRecord[]>();
    if (messageIds.length === 0) return cards;
    const rows = await this.prisma.mistake.findMany({
      where: { messageId: { in: messageIds }, cardShown: true },
      orderBy: [{ messageId: 'asc' }, { position: 'asc' }],
    });
    for (const row of rows) cards.set(row.messageId, [...(cards.get(row.messageId) ?? []), row]);
    return cards;
  }

  async countCategoriesBefore(
    sessionId: string,
    beforeSeq: number,
  ): Promise<Map<MistakeCategory, number>> {
    const rows = await this.prisma.mistake.groupBy({
      by: ['category'],
      where: { sessionId, dismissedAt: null, message: { seq: { lt: beforeSeq } } },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.category, row._count._all]));
  }

  async dismiss(userId: string, sessionId: string, mistakeId: string, now: Date): Promise<boolean> {
    const owned = { id: mistakeId, sessionId, session: { userId } };
    // `dismissedAt: null` keeps the first time; a second call finds the row and changes nothing.
    await this.prisma.mistake.updateMany({
      where: { ...owned, dismissedAt: null },
      data: { dismissedAt: now },
    });
    return (await this.prisma.mistake.count({ where: owned })) > 0;
  }
}
