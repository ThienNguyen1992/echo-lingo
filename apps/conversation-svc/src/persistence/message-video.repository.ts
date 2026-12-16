import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { MessageVideoRecord } from './records';

/** What a turn saves for one card (the repository adds `id`, `followedUpAt` and `createdAt`). */
export type NewMessageVideo = Omit<MessageVideoRecord, 'id' | 'followedUpAt' | 'createdAt'> & {
  /** The id the page already got in the `videos` event (a turn shows cards before the message is stored). */
  id?: string;
};

/**
 * Repository pattern (https://refactoring.guru/design-patterns/repository) for data-model.md
 * message_videos (feature 006). Reads that come from a request go through the session's owner, so
 * a learner can never reach another learner's cards or start a follow-up on them.
 */
export abstract class MessageVideoRepository {
  /**
   * Saves the cards of one partner message; a (message, position) pair that already exists is
   * skipped (a retried turn). Returns the rows that were stored, in the order given.
   */
  abstract saveAll(items: NewMessageVideo[]): Promise<MessageVideoRecord[]>;
  /** The cards under each message, by position (messages without a card are absent). */
  abstract cardsOfMessages(messageIds: string[]): Promise<Map<string, MessageVideoRecord[]>>;
  /** One card of the learner's own session, or null when it is not theirs or does not exist. */
  abstract findCard(
    userId: string,
    sessionId: string,
    messageId: string,
    videoId: string,
  ): Promise<MessageVideoRecord | null>;
  /**
   * Marks the follow-up of a card as made, once and atomically: true for the call that did it,
   * false when it was already made (FR-019, FR-021).
   */
  abstract markFollowedUp(cardId: string, now: Date): Promise<boolean>;
}

/** Adapter pattern: MessageVideoRepository on the Prisma client. */
@Injectable()
export class PrismaMessageVideoRepository extends MessageVideoRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async saveAll(items: NewMessageVideo[]): Promise<MessageVideoRecord[]> {
    if (items.length === 0) return [];
    const rows = await this.prisma.messageVideo.createManyAndReturn({
      data: items,
      skipDuplicates: true,
    });
    const byKey = new Map(rows.map((row) => [`${row.messageId}:${row.position}`, row]));
    return items.flatMap((item) => byKey.get(`${item.messageId}:${item.position}`) ?? []);
  }

  async cardsOfMessages(messageIds: string[]): Promise<Map<string, MessageVideoRecord[]>> {
    const cards = new Map<string, MessageVideoRecord[]>();
    if (messageIds.length === 0) return cards;
    const rows = await this.prisma.messageVideo.findMany({
      where: { messageId: { in: messageIds } },
      orderBy: [{ messageId: 'asc' }, { position: 'asc' }],
    });
    for (const row of rows) cards.set(row.messageId, [...(cards.get(row.messageId) ?? []), row]);
    return cards;
  }

  findCard(
    userId: string,
    sessionId: string,
    messageId: string,
    videoId: string,
  ): Promise<MessageVideoRecord | null> {
    return this.prisma.messageVideo.findFirst({
      where: { videoId, messageId, message: { sessionId, session: { userId } } },
    });
  }

  async markFollowedUp(cardId: string, now: Date): Promise<boolean> {
    // `followedUpAt: null` makes the update win once: a second caller finds no row to change.
    const result = await this.prisma.messageVideo.updateMany({
      where: { id: cardId, followedUpAt: null },
      data: { followedUpAt: now },
    });
    return result.count === 1;
  }
}
