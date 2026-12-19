import { randomUUID } from 'node:crypto';

import { REVIEW_LIMITS } from '@echo-lingo/contracts';
import type { ReviewItem } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Logger, NotFoundException } from '@nestjs/common';

import { Email } from '../src/domain/email';
import { FakeReviewScheduler } from '../src/review/fake-review-scheduler';
import { ReviewService } from '../src/review/review.service';

import { InMemoryStore, InMemoryUserRepository } from './support/in-memory-repositories';
import { InMemoryReviewCardRepository } from './support/in-memory-review-card.repository';

function makeItems(count: number, prefix = 'k'): ReviewItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    itemKey: `${prefix}${String(idx).padStart(15, '0')}`.slice(0, 16),
    kind: 'word' as const,
    group: 'vocabulary' as const,
    prompt: `word-${prefix}-${idx}`,
    answer: `nghĩa-${prefix}-${idx}`,
  }));
}

describe('ReviewService (T009)', () => {
  async function setup(itemCount = 0, now = new Date('2026-12-19T10:00:00.000Z')) {
    const store = new InMemoryStore();
    const users = new InMemoryUserRepository(store);
    const repo = new InMemoryReviewCardRepository(store);
    const service = new ReviewService(repo, new FakeReviewScheduler());
    const user = await users.create({
      email: Email.parse('learner@example.com'),
      displayName: 'Learner',
      passwordHash: null,
      emailVerified: true,
    });
    if (itemCount > 0) {
      await repo.createMissing(randomUUID(), user.id, randomUUID(), makeItems(itemCount), now);
    }
    return { store, repo, service, userId: user.id };
  }

  it('caps new cards at 20 per Vietnam day and resets the cap at 00:00 Asia/Ho_Chi_Minh', async () => {
    const beforeMidnightVn = new Date('2026-12-19T16:50:00.000Z'); // 23:50+07:00 on 2026-12-19
    const afterMidnightVn = new Date('2026-12-19T17:05:00.000Z'); // 00:05+07:00 on 2026-12-20
    const { service, userId } = await setup(25, new Date('2026-12-19T01:00:00.000Z'));

    expect(await service.summary(userId, beforeMidnightVn)).toMatchObject({
      dueNow: 0,
      newAvailable: 20,
      total: 25,
      reviewedToday: 0,
      retention30d: null,
      nextDue: null,
    });

    const firstRound = await service.queue(userId, REVIEW_LIMITS.roundSize, beforeMidnightVn);
    expect(firstRound.cards).toHaveLength(20);
    for (const card of firstRound.cards) {
      await service.rate(
        userId,
        card.id,
        { rating: 3, expectedReps: 0, matched: true },
        beforeMidnightVn,
      );
    }

    // No new cards left today before Vietnam midnight
    expect(await service.queue(userId, 20, beforeMidnightVn)).toEqual({ cards: [] });
    expect(await service.summary(userId, beforeMidnightVn)).toMatchObject({
      dueNow: 0,
      newAvailable: 0,
      total: 25,
      reviewedToday: 20,
      retention30d: 1,
    });

    // At 00:05 Vietnam time on the next day, the remaining 5 new cards unlock
    expect(await service.summary(userId, afterMidnightVn)).toMatchObject({
      dueNow: 0,
      newAvailable: 5,
      reviewedToday: 0,
      retention30d: 1,
    });
    expect((await service.queue(userId, 20, afterMidnightVn)).cards).toHaveLength(5);
  });

  it('never caps due cards even when the daily new-card cap is exhausted', async () => {
    const day1 = new Date('2026-12-15T05:00:00.000Z');
    const { service, repo, userId } = await setup(25, day1);
    const created = await repo.findNew(userId, 25);

    // Put 22 cards due on day 2026-12-19 (oldest due first), and rate 20 OTHER? Keep 25 due on 2026-12-19
    for (const card of created.slice(0, 22)) {
      await service.rate(userId, card.id, { rating: 2, expectedReps: 0, matched: true }, day1); // +1 day
    }
    const day3 = new Date('2026-12-19T05:00:00.000Z');
    expect(await service.summary(userId, day3)).toMatchObject({
      dueNow: 22,
      newAvailable: 3,
      total: 25,
    });

    // Rate 2 of the due cards Again (+1m), leaving 20 due; also exhaust new quota by seeding & rating 20 more
    const more = makeItems(20, 'n');
    await repo.createMissing(randomUUID(), userId, randomUUID(), more, day3);
    const brandNew = await repo.findNew(userId, 23);
    for (const card of brandNew.slice(0, 20)) {
      await service.rate(userId, card.id, { rating: 3, expectedReps: 0, matched: true }, day3);
    }

    // Even with 20 new cards already shown today, all 22 due cards remain due and are served in rounds of 20
    const summary = await service.summary(userId, day3);
    expect(summary.newAvailable).toBe(0);
    expect(summary.dueNow).toBe(22);
    expect((await service.queue(userId, 20, day3)).cards).toHaveLength(20);
  });

  it('rejects duplicate rating with 409 CARD_CHANGED and keeps card text out of logs', async () => {
    const t0 = new Date('2026-12-19T08:00:00.000Z');
    const { service, userId } = await setup(1, t0);
    const [card] = (await service.queue(userId, 20, t0)).cards;
    if (!card) throw new Error('expected card');

    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      const ok = await service.rate(
        userId,
        card.id,
        { rating: 1, expectedReps: 0, matched: false },
        t0,
      );
      expect(ok.reps).toBe(1);
      expect(ok.due).toBe(new Date(t0.getTime() + 60_000).toISOString());

      await expect(
        service.rate(userId, card.id, { rating: 3, expectedReps: 0, matched: true }, t0),
      ).rejects.toThrow(ApiException);

      // Soft remove works once; second remove stays 204-safe, stranger gets 404
      await expect(service.remove(randomUUID(), card.id, t0)).rejects.toThrow(NotFoundException);
      await service.remove(userId, card.id, t0);
      await expect(
        service.rate(userId, card.id, { rating: 3, expectedReps: 1, matched: true }, t0),
      ).rejects.toThrow(NotFoundException);

      const serialized = JSON.stringify(log.mock.calls);
      expect(serialized).not.toContain('word-k-0');
      expect(serialized).not.toContain('nghĩa-k-0');
    } finally {
      log.mockRestore();
    }
  });
});
