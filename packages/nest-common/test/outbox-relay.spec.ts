import { randomUUID } from 'node:crypto';

import { OutboxPublisher, OutboxRelay, OutboxRepository } from '../src/messaging';
import type { OutboxRecord } from '../src/messaging';

// T060 (feature 003, US4) and T003 (feature 015): the Transactional Outbox relay.

class MemoryOutbox extends OutboxRepository {
  readonly rows: OutboxRecord[] = [];

  pending(limit: number): Promise<OutboxRecord[]> {
    const waiting = this.rows.filter((row) => row.publishedAt === null);
    waiting.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return Promise.resolve(waiting.slice(0, limit));
  }

  markPublished(eventId: string, at: Date): Promise<void> {
    const row = this.rows.find((item) => item.eventId === eventId);
    if (row) row.publishedAt = at;
    return Promise.resolve();
  }
}

class ScriptedPublisher extends OutboxPublisher {
  sent: unknown[] = [];
  /** Envelopes refused while this returns true. */
  refuse: (envelope: unknown) => boolean = () => false;

  publish(envelope: unknown): Promise<void> {
    if (this.refuse(envelope)) return Promise.reject(new Error('broker down'));
    this.sent.push(envelope);
    return Promise.resolve();
  }
}

function setup() {
  const outbox = new MemoryOutbox();
  const publisher = new ScriptedPublisher();
  const now = new Date('2026-12-06T10:00:00.000Z');
  const relay = new OutboxRelay(outbox, publisher, {
    intervalMs: 60_000,
    batchSize: 10,
    now: () => now,
  });
  const add = (name: string, createdAt: string) => {
    const row: OutboxRecord = {
      eventId: randomUUID(),
      type: 'session.ended',
      envelope: { name },
      createdAt: new Date(createdAt),
      publishedAt: null,
    };
    outbox.rows.push(row);
    return row;
  };
  return { publisher, relay, now, add };
}

describe('OutboxRelay', () => {
  it('publishes pending events oldest first and marks them published', async () => {
    const { publisher, relay, now, add } = setup();
    const second = add('second', '2026-12-06T09:00:02.000Z');
    const first = add('first', '2026-12-06T09:00:01.000Z');

    await expect(relay.kick()).resolves.toBe(2);
    expect(publisher.sent).toEqual([{ name: 'first' }, { name: 'second' }]);
    expect(first.publishedAt).toBe(now);
    expect(second.publishedAt).toBe(now);

    await expect(relay.kick()).resolves.toBe(0);
    expect(publisher.sent).toHaveLength(2);
  });

  it('keeps the row when the broker fails, stops the round, and retries later', async () => {
    const { publisher, relay, add } = setup();
    const a = add('a', '2026-12-06T09:00:01.000Z');
    const b = add('b', '2026-12-06T09:00:02.000Z');
    publisher.refuse = () => true;

    await expect(relay.kick()).resolves.toBe(0);
    expect(a.publishedAt).toBeNull();
    expect(b.publishedAt).toBeNull();
    expect(publisher.sent).toEqual([]);

    publisher.refuse = () => false;
    await expect(relay.kick()).resolves.toBe(2);
    expect(publisher.sent).toEqual([{ name: 'a' }, { name: 'b' }]);
  });

  it('keeps the order: a failed event blocks the newer ones until it goes through', async () => {
    const { publisher, relay, add } = setup();
    const a = add('a', '2026-12-06T09:00:01.000Z');
    const b = add('b', '2026-12-06T09:00:02.000Z');
    publisher.refuse = (envelope) => (envelope as { name: string }).name === 'a';

    await relay.kick();
    expect(a.publishedAt).toBeNull();
    expect(b.publishedAt).toBeNull();
  });

  it('a kick during a round runs one more round for events committed meanwhile', async () => {
    const { publisher, relay, add } = setup();
    add('a', '2026-12-06T09:00:01.000Z');
    const firstRound = relay.kick();
    add('b', '2026-12-06T09:00:02.000Z');
    const secondKick = relay.kick();
    expect(secondKick).toBe(firstRound);
    await expect(firstRound).resolves.toBe(2);
    expect(publisher.sent).toEqual([{ name: 'a' }, { name: 'b' }]);
  });

  it('runs on a timer after start and stops on shutdown', async () => {
    jest.useFakeTimers();
    try {
      const { publisher, relay, add } = setup();
      relay.onApplicationBootstrap();
      await jest.advanceTimersByTimeAsync(0);
      add('late', '2026-12-06T09:00:03.000Z');
      await jest.advanceTimersByTimeAsync(60_000);
      expect(publisher.sent).toEqual([{ name: 'late' }]);
      await relay.onModuleDestroy();
      add('after', '2026-12-06T09:00:04.000Z');
      await jest.advanceTimersByTimeAsync(120_000);
      expect(publisher.sent).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
