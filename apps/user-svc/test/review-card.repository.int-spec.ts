import { randomUUID } from 'node:crypto';

import type { ReviewItem } from '@echo-lingo/contracts';

import { Email } from '../src/domain/email';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaUserRepository } from '../src/persistence/user.repository';
import { FakeReviewScheduler } from '../src/review/fake-review-scheduler';
import { PrismaReviewCardRepository } from '../src/review/review-card.repository';

const url = process.env['USER_DB_TEST_URL'];
if (!url) throw new Error('USER_DB_TEST_URL is required for review-card.repository.int-spec.ts');

function item(hexSeed: string, overrides: Partial<ReviewItem> = {}): ReviewItem {
  return {
    itemKey: hexSeed.padEnd(16, 'a').slice(0, 16),
    kind: 'mistake',
    group: 'grammar',
    prompt: `Wrong sentence ${hexSeed}`,
    answer: `Right sentence ${hexSeed}`,
    ...overrides,
  };
}

describe('PrismaReviewCardRepository (PostgreSQL integration, T013)', () => {
  const prisma = new PrismaService({ USER_DB_URL: url });
  const users = new PrismaUserRepository(prisma);
  const repo = new PrismaReviewCardRepository(prisma);
  const scheduler = new FakeReviewScheduler();

  afterAll(() => prisma.$disconnect());

  const createLearner = () =>
    users.create({
      email: Email.parse(`rev-int-${randomUUID()}@example.com`),
      passwordHash: 'hash',
      emailVerified: true,
      displayName: 'Review Int',
    });

  it('enforces unique (user_id, item_key), idempotent eventId, soft removal, and rolls back when learner is missing', async () => {
    const missingId = randomUUID();
    const skipped = await repo.createMissing(randomUUID(), missingId, randomUUID(), [
      item('00000001'),
    ]);
    expect(skipped).toEqual({ outcome: 'skipped', createdCount: 0 });

    const learner = await createLearner();
    const t0 = new Date('2026-12-19T02:00:00.000Z');
    const eventId = randomUUID();
    const first = [item('aa000001'), item('bb000002')];

    expect(await repo.createMissing(eventId, learner.id, randomUUID(), first, t0)).toEqual({
      outcome: 'created',
      createdCount: 2,
    });
    expect(await repo.createMissing(eventId, learner.id, randomUUID(), first, t0)).toEqual({
      outcome: 'duplicate',
      createdCount: 0,
    });

    const created = await repo.findNew(learner.id, 10);
    const secondCard = created[1];
    if (!secondCard) throw new Error('expected 2 cards');
    expect(await repo.softRemove(learner.id, secondCard.id, t0)).toBe(true);

    const res2 = await repo.createMissing(
      randomUUID(),
      learner.id,
      randomUUID(),
      [item('aa000001'), item('bb000002'), item('cc000003')],
      new Date(t0.getTime() + 1000),
    );
    expect(res2).toEqual({ outcome: 'created', createdCount: 1 });
    expect((await repo.counts(learner.id, new Date(t0.getTime() + 2000))).total).toBe(2);
  });

  it('serializes two parallel ratings with FOR UPDATE so exactly one succeeds and one returns conflict', async () => {
    const learner = await createLearner();
    const t0 = new Date('2026-12-19T04:00:00.000Z');
    await repo.createMissing(randomUUID(), learner.id, randomUUID(), [item('dd000001')], t0);
    const [card] = await repo.findNew(learner.id, 5);
    if (!card) throw new Error('expected card');

    const [r1, r2] = await Promise.all([
      repo.applyRating({
        userId: learner.id,
        cardId: card.id,
        expectedReps: 0,
        rating: 3,
        matched: true,
        now: t0,
        schedule: (m) => scheduler.schedule(m, 3, t0),
      }),
      repo.applyRating({
        userId: learner.id,
        cardId: card.id,
        expectedReps: 0,
        rating: 4,
        matched: true,
        now: t0,
        schedule: (m) => scheduler.schedule(m, 4, t0),
      }),
    ]);

    const outcomes = [r1.outcome, r2.outcome].sort();
    expect(outcomes).toEqual(['applied', 'conflict']);
    expect(await repo.reviewedSince(learner.id, t0)).toBe(1);
    expect(await repo.newShownSince(learner.id, t0)).toBe(1);
  });

  it('orders due cards oldest-first ahead of future due cards and reports counts & retention', async () => {
    const learner = await createLearner();
    const t1 = new Date('2026-12-19T06:00:00.000Z');
    const t2 = new Date('2026-12-19T06:01:00.000Z');
    await repo.createMissing(randomUUID(), learner.id, randomUUID(), [item('ee000001')], t1);
    await repo.createMissing(randomUUID(), learner.id, randomUUID(), [item('ff000002')], t2);

    const newList = await repo.findNew(learner.id, 10);
    const [c1, c2] = newList;
    if (!c1 || !c2) throw new Error('expected 2 cards');
    expect(c1.itemKey).toBe('ee000001aaaaaaa'.padEnd(16, 'a').slice(0, 16));

    // c1 -> Good (+3d), c2 -> Again (+1m)
    await repo.applyRating({
      userId: learner.id,
      cardId: c1.id,
      expectedReps: 0,
      rating: 3,
      matched: true,
      now: t1,
      schedule: (m) => scheduler.schedule(m, 3, t1),
    });
    await repo.applyRating({
      userId: learner.id,
      cardId: c2.id,
      expectedReps: 0,
      rating: 1,
      matched: false,
      now: t2,
      schedule: (m) => scheduler.schedule(m, 1, t2),
    });

    const at5Min = new Date(t2.getTime() + 5 * 60_000);
    expect((await repo.findDue(learner.id, at5Min, 10)).map((c) => c.id)).toEqual([c2.id]);
    expect(await repo.counts(learner.id, at5Min)).toEqual({
      dueNow: 1,
      newCards: 0,
      total: 2,
      nextDue: new Date(t1.getTime() + 3 * 86_400_000),
    });

    const after4Days = new Date(t1.getTime() + 4 * 86_400_000);
    expect((await repo.findDue(learner.id, after4Days, 10)).map((c) => c.id)).toEqual([
      c2.id,
      c1.id,
    ]);
    expect(await repo.retentionSince(learner.id, t1)).toEqual({ total: 2, passed: 1 });
  });
});
