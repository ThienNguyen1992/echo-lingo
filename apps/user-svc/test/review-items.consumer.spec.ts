import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { createEnvelope, EVENTS_DLX, EVENTS_EXCHANGE, ROUTING_KEYS } from '@echo-lingo/contracts';
import type { EventEnvelope, ReviewItem } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import { Email } from '../src/domain/email';
import { FakeReviewScheduler } from '../src/review/fake-review-scheduler';
import { ReviewImportService } from '../src/review/review-import.service';
import { REVIEW_ITEMS_QUEUE, ReviewItemsConsumer } from '../src/review/review-items.consumer';

import { InMemoryStore, InMemoryUserRepository } from './support/in-memory-repositories';
import { InMemoryReviewCardRepository } from './support/in-memory-review-card.repository';

function item(key: string, overrides: Partial<ReviewItem> = {}): ReviewItem {
  return {
    itemKey: key,
    kind: 'mistake',
    group: 'grammar',
    prompt: 'Yesterday I go home.',
    answer: 'Yesterday I went home.',
    ...overrides,
  };
}

function makeEnvelope(
  userId: string,
  items: ReviewItem[],
  sessionId = randomUUID(),
): EventEnvelope<'session.review_items_ready'> {
  return createEnvelope(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY, {
    userId,
    sessionId,
    items,
  });
}

describe('ReviewItemsConsumer (T008)', () => {
  async function setup() {
    const store = new InMemoryStore();
    const users = new InMemoryUserRepository(store);
    const repo = new InMemoryReviewCardRepository(store);
    const importer = new ReviewImportService(repo);
    const consumer = new ReviewItemsConsumer(importer);
    const learnerA = await users.create({
      email: Email.parse('alice@example.com'),
      displayName: 'Alice',
      passwordHash: null,
      emailVerified: true,
    });
    const learnerB = await users.create({
      email: Email.parse('bob@example.com'),
      displayName: 'Bob',
      passwordHash: null,
      emailVerified: true,
    });
    return { store, repo, consumer, learnerA: learnerA.id, learnerB: learnerB.id };
  }

  it('declares a durable queue with dead-letter exchange on english.events', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      ReviewItemsConsumer.prototype,
      'onReviewItemsReady',
    );
    const fn = descriptor?.value as object;
    const meta = Reflect.getMetadataKeys(fn).map((k) => Reflect.getMetadata(k, fn));
    expect(REVIEW_ITEMS_QUEUE).toBe('user-svc.session.review_items_ready');
    expect(JSON.stringify(meta)).toContain(EVENTS_EXCHANGE);
    expect(JSON.stringify(meta)).toContain(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY);
    expect(JSON.stringify(meta)).toContain(EVENTS_DLX);

    // Verify errorHandler nacks without requeue so invalid payloads move to english.events.dead.
    const subMeta = meta.find(
      (m) => m && typeof m === 'object' && 'errorHandler' in (m as Record<string, unknown>),
    ) as { errorHandler: (ch: { nack: jest.Mock }, msg: object) => void } | undefined;
    expect(subMeta).toBeDefined();
    const nack = jest.fn();
    const rawMsg = {};
    subMeta?.errorHandler({ nack }, rawMsg);
    expect(nack).toHaveBeenCalledWith(rawMsg, false, false);
  });

  it('delivers event twice -> one card per item, leaves another learner untouched', async () => {
    const { store, consumer, learnerA, learnerB } = await setup();
    const envelope = makeEnvelope(learnerA, [
      item('1111111111111111'),
      item('2222222222222222', {
        kind: 'word',
        group: 'vocabulary',
        prompt: 'groceries',
        answer: 'thực phẩm',
      }),
    ]);

    await consumer.onReviewItemsReady(envelope);
    await consumer.onReviewItemsReady(envelope);

    expect(store.reviewCards.filter((c) => c.userId === learnerA)).toHaveLength(2);
    expect(store.reviewCards.filter((c) => c.userId === learnerB)).toHaveLength(0);
  });

  it('keeps learning progress from an earlier session and never recreates a removed card', async () => {
    const { store, repo, consumer, learnerA } = await setup();
    const t0 = new Date('2026-12-19T02:00:00.000Z');
    const keepItem = item('aaaaaaaaaaaaaaaa');
    const removeItem = item('bbbbbbbbbbbbbbbb');
    await consumer.onReviewItemsReady(makeEnvelope(learnerA, [keepItem, removeItem]));

    const cards = await repo.findNew(learnerA, 10);
    const keepCard = cards.find((c) => c.itemKey === keepItem.itemKey);
    const removeCard = cards.find((c) => c.itemKey === removeItem.itemKey);
    if (!keepCard || !removeCard) throw new Error('expected both cards');

    const scheduler = new FakeReviewScheduler();
    await repo.applyRating({
      userId: learnerA,
      cardId: keepCard.id,
      expectedReps: 0,
      rating: 3,
      matched: true,
      now: t0,
      schedule: (m) => scheduler.schedule(m, 3, t0),
    });
    await repo.softRemove(learnerA, removeCard.id, t0);

    // Same two items arrive again from a second session (+ a brand new one)
    const addedItem = item('cccccccccccccccc');
    await consumer.onReviewItemsReady(makeEnvelope(learnerA, [keepItem, removeItem, addedItem]));

    const refreshed = store.reviewCards.find((c) => c.id === keepCard.id);
    const stillRemoved = store.reviewCards.find((c) => c.id === removeCard.id);
    expect(refreshed?.reps).toBe(1);
    expect(refreshed?.state).toBe(2);
    expect(stillRemoved?.removedAt).not.toBeNull();
    expect(store.reviewCards.filter((c) => c.userId === learnerA)).toHaveLength(3);
  });

  it('rejects an invalid payload for dead-letter handling and logs no card text', async () => {
    const { store, consumer, learnerA } = await setup();
    const bad = {
      eventId: randomUUID(),
      type: ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY,
      version: 1,
      occurredAt: new Date().toISOString(),
      payload: { userId: learnerA, sessionId: randomUUID(), items: [] },
    };
    await expect(consumer.onReviewItemsReady(bad as never)).rejects.toThrow();
    expect(store.reviewCards).toHaveLength(0);

    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      const valid = makeEnvelope(learnerA, [item('dddddddddddddddd')]);
      await consumer.onReviewItemsReady(valid);
      const serialized = JSON.stringify(log.mock.calls);
      expect(serialized).toContain(valid.eventId);
      expect(serialized).not.toContain('Yesterday I go home');
      expect(serialized).not.toContain('Yesterday I went home');
      expect(serialized).not.toContain(learnerA);
    } finally {
      log.mockRestore();
    }
  });
});
