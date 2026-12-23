import type { MistakeCategory } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { MistakeRecord, SimilarMistake } from './records';

/** What a turn saves for one mistake (the repository adds `id`, `dismissedAt` and `createdAt`). */
export type NewMistake = Omit<MistakeRecord, 'id' | 'dismissedAt' | 'createdAt' | 'similarMistake'>;

/** Rules given to one analysis (feature 016, research R6). */
export const MAX_EARLIER_RULES = 40;

const SIMILAR = {
  id: true,
  corrected: true,
  dismissedAt: true,
  createdAt: true,
  message: { select: { content: true } },
} as const;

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
  /**
   * Feature 016 (FR-019): the different rules the learner broke in other sessions, latest first, at most
   * `MAX_EARLIER_RULES`; mistakes they dismissed do not count.
   */
  abstract earlierRules(userId: string, sessionId: string): Promise<string[]>;
  /** The learner's latest not dismissed mistake of another session for each of `rules`, by rule. */
  abstract findSameRule(
    userId: string,
    sessionId: string,
    rules: string[],
  ): Promise<Map<string, SimilarMistake>>;
  /** Marks a mistake dismissed once; false when it is not in this learner's session. */
  abstract dismiss(
    userId: string,
    sessionId: string,
    mistakeId: string,
    now: Date,
  ): Promise<boolean>;
}

const otherSessions = (userId: string, sessionId: string) => ({
  sessionId: { not: sessionId },
  session: { userId },
  dismissedAt: null,
});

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
      include: { similarMistake: { select: SIMILAR } },
      orderBy: [{ message: { seq: 'asc' } }, { position: 'asc' }],
    });
  }

  async cardsOfMessages(messageIds: string[]): Promise<Map<string, MistakeRecord[]>> {
    const cards = new Map<string, MistakeRecord[]>();
    if (messageIds.length === 0) return cards;
    const rows = await this.prisma.mistake.findMany({
      where: { messageId: { in: messageIds }, cardShown: true },
      include: { similarMistake: { select: SIMILAR } },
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

  async earlierRules(userId: string, sessionId: string): Promise<string[]> {
    const rows = await this.prisma.mistake.groupBy({
      by: ['rule'],
      where: { ...otherSessions(userId, sessionId), rule: { not: null } },
      orderBy: { _max: { createdAt: 'desc' } },
      take: MAX_EARLIER_RULES,
    });
    return rows.flatMap((row) => row.rule ?? []);
  }

  async findSameRule(
    userId: string,
    sessionId: string,
    rules: string[],
  ): Promise<Map<string, SimilarMistake>> {
    if (rules.length === 0) return new Map();
    // shortcut: Prisma reads every mistake with these rules, use DISTINCT ON when a learner has thousands.
    const rows = await this.prisma.mistake.findMany({
      where: { ...otherSessions(userId, sessionId), rule: { in: rules } },
      select: { ...SIMILAR, rule: true },
      orderBy: { createdAt: 'desc' },
      distinct: ['rule'],
    });
    return new Map(rows.flatMap(({ rule, ...found }) => (rule ? [[rule, found]] : [])));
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
