import { randomUUID } from 'node:crypto';

import type { ReviewItem } from '@echo-lingo/contracts';

import { Email } from '../src/domain/email';
import { FakeReviewScheduler } from '../src/review/fake-review-scheduler';

import { InMemoryStore, InMemoryUserRepository } from './support/in-memory-repositories';
import { InMemoryReviewCardRepository } from './support/in-memory-review-card.repository';

function sampleItem(suffix: string, overrides: Partial<ReviewItem> = {}): ReviewItem {
  return {
    itemKey: suffix.padEnd(16, '0').slice(0, 16),
    kind: 'mistake',
    group: 'grammar',
    prompt: `I goes to school (${suffix})`,
    answer: `I go to school (${suffix})`,
    ...overrides,
  };
}

describe('ReviewCardRepository (T007)', () => {
  const scheduler = new FakeReviewScheduler();

  async function setup() {
    const store = new InMemoryStore();
    const users = new InMemoryUserRepository(store);
    const repo = new InMemoryReviewCardRepository(store);
    const learnerA = await users.create({
      email: Email.parse('a@example.com'),
      displayName: 'Learner A',
      passwordHash: null,
      emailVerified: true,
    });
    const learnerB = await users.create({
      email: Email.parse('b@example.com'),
      displayName: 'Learner B',
      passwordHash: null,
      emailVerified: true,
    });
    return { store, repo, learnerA: learnerA.id, learnerB: learnerB.id };
  }

  it('creates missing cards idempotently per eventId and skips existing or removed keys', async () => {
    const { repo, learnerA, learnerB } = await setup();
    const eventId = randomUUID();
    const sessionA = randomUUID();
    const t0 = new Date('2026-12-19T01:00:00.000Z');
    const items = [
      sampleItem('aaaaaaaaaaaaaaaa'),
      sampleItem('bbbbbbbbbbbbbbbb', {
        kind: 'word',
        group: 'vocabulary',
        prompt: 'supermarket',
        answer: 'siêu thị',
      }),
    ];

    expect(await repo.createMissing(eventId, learnerA, sessionA, items, t0)).toEqual({
      outcome: 'created',
      createdCount: 2,
    });
    // Same eventId twice -> duplicate
    expect(await repo.createMissing(eventId, learnerA, sessionA, items, t0)).toEqual({
      outcome: 'duplicate',
      createdCount: 0,
    });

    // Rate card a so its progress moves forward
    const [cardA, cardB] = await repo.findNew(learnerA, 10);
    if (!cardA || !cardB) throw new Error('expected two new cards');
    const rated = await repo.applyRating({
      userId: learnerA,
      cardId: cardA.id,
      expectedReps: 0,
      rating: 3,
      matched: true,
      now: t0,
      schedule: (m) => scheduler.schedule(m, 3, t0),
    });
    expect(rated.outcome).toBe('applied');

    // Soft-remove card B
    expect(await repo.softRemove(learnerA, cardB.id, t0)).toBe(true);

    // Second session sends both keys + 1 new key c
    const [firstItem, secondItem] = items;
    if (!firstItem || !secondItem) throw new Error('expected items');
    const res2 = await repo.createMissing(
      randomUUID(),
      learnerA,
      randomUUID(),
      [firstItem, secondItem, sampleItem('cccccccccccccccc')],
      new Date('2026-12-19T02:00:00.000Z'),
    );
    expect(res2).toEqual({ outcome: 'created', createdCount: 1 });

    // Card A kept its reps = 1, Card B stayed removed, Card C is new, Learner B untouched
    const summary = await repo.counts(learnerA, new Date('2026-12-19T02:00:00.000Z'));
    expect(summary).toEqual({
      dueNow: 0,
      newCards: 1,
      total: 2,
      nextDue: new Date(t0.getTime() + 3 * 86_400_000),
    });
    expect(await repo.counts(learnerB, new Date('2026-12-19T02:00:00.000Z'))).toEqual({
      dueNow: 0,
      newCards: 0,
      total: 0,
      nextDue: null,
    });
  });

  it('skips missing learners without consuming eventId and protects cross-learner access', async () => {
    const { repo, learnerA, learnerB } = await setup();
    const missingUser = randomUUID();
    const eventId = randomUUID();
    const t0 = new Date('2026-12-19T01:00:00.000Z');

    expect(
      await repo.createMissing(
        eventId,
        missingUser,
        randomUUID(),
        [sampleItem('aaaaaaaaaaaaaaaa')],
        t0,
      ),
    ).toEqual({ outcome: 'skipped', createdCount: 0 });

    await repo.createMissing(
      randomUUID(),
      learnerA,
      randomUUID(),
      [sampleItem('aaaaaaaaaaaaaaaa')],
      t0,
    );
    const [cardA] = await repo.findNew(learnerA, 10);
    if (!cardA) throw new Error('expected card A');

    // Another learner cannot rate or remove A's card
    expect(
      await repo.applyRating({
        userId: learnerB,
        cardId: cardA.id,
        expectedReps: 0,
        rating: 3,
        matched: true,
        now: t0,
        schedule: (m) => scheduler.schedule(m, 3, t0),
      }),
    ).toEqual({ outcome: 'missing' });
    expect(await repo.softRemove(learnerB, cardA.id, t0)).toBe(false);
    // Owner softRemove is idempotent and returns true both times
    expect(await repo.softRemove(learnerA, cardA.id, t0)).toBe(true);
    expect(await repo.softRemove(learnerA, cardA.id, new Date(t0.getTime() + 1000))).toBe(true);
  });

  it('orders due cards oldest-first, rejects stale expectedReps, and tracks retention & daily counts', async () => {
    const { repo, learnerA } = await setup();
    const t0 = new Date('2026-12-19T01:00:00.000Z');
    await repo.createMissing(
      randomUUID(),
      learnerA,
      randomUUID(),
      [sampleItem('1111111111111111'), sampleItem('2222222222222222')],
      t0,
    );
    const [c1, c2] = await repo.findNew(learnerA, 10);
    if (!c1 || !c2) throw new Error('expected two cards');

    // Rate c1 Good (+3d), c2 Again (+1m)
    await repo.applyRating({
      userId: learnerA,
      cardId: c1.id,
      expectedReps: 0,
      rating: 3,
      matched: true,
      now: t0,
      schedule: (m) => scheduler.schedule(m, 3, t0),
    });
    await repo.applyRating({
      userId: learnerA,
      cardId: c2.id,
      expectedReps: 0,
      rating: 1,
      matched: false,
      now: t0,
      schedule: (m) => scheduler.schedule(m, 1, t0),
    });

    // Stale expectedReps = 0 returns conflict with current card
    const conflict = await repo.applyRating({
      userId: learnerA,
      cardId: c1.id,
      expectedReps: 0,
      rating: 4,
      matched: true,
      now: t0,
      schedule: (m) => scheduler.schedule(m, 4, t0),
    });
    expect(conflict.outcome).toBe('conflict');
    if (conflict.outcome === 'conflict') {
      expect(conflict.card.reps).toBe(1);
    }

    // After 4 days, both are due: c2 (+1m) comes before c1 (+3d)
    const tFuture = new Date(t0.getTime() + 4 * 86_400_000);
    const due = await repo.findDue(learnerA, tFuture, 10);
    expect(due.map((c) => c.id)).toEqual([c2.id, c1.id]);

    expect(await repo.newShownSince(learnerA, t0)).toBe(2);
    expect(await repo.reviewedSince(learnerA, t0)).toBe(2);
    expect(await repo.retentionSince(learnerA, t0)).toEqual({ total: 2, passed: 1 });
  });
});
