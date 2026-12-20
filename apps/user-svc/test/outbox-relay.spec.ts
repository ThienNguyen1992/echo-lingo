import { OutboxRelay } from '../src/events/outbox-relay';

import { InMemoryOutboxRepository, InMemoryStore } from './support/in-memory-repositories';
import { RecordingOutboxPublisher } from './support/test-app';

// T003 (feature 015): the outbox relay publishes stored events oldest first, keeps order when the
// broker fails, and never publishes an event twice after it succeeded.

function setup() {
  const store = new InMemoryStore();
  const outbox = new InMemoryOutboxRepository(store);
  const publisher = new RecordingOutboxPublisher();
  const now = new Date('2026-12-20T10:00:00Z');
  const relay = new OutboxRelay(outbox, publisher, { intervalMs: 60_000, now: () => now });
  const add = (eventId: string, createdAt: string) =>
    store.outbox.push({
      eventId,
      type: 'user.deleted',
      envelope: { eventId },
      createdAt: new Date(createdAt),
      publishedAt: null,
    });
  return { store, publisher, relay, add, now };
}

describe('OutboxRelay', () => {
  it('publishes pending events in order and marks them published', async () => {
    const { store, publisher, relay, add, now } = setup();
    add('e1', '2026-12-20T09:00:00Z');
    add('e2', '2026-12-20T09:01:00Z');

    await expect(relay.kick()).resolves.toBe(2);

    expect(publisher.published).toEqual([{ eventId: 'e1' }, { eventId: 'e2' }]);
    expect(store.outbox.every((row) => row.publishedAt?.getTime() === now.getTime())).toBe(true);
  });

  it('keeps the row pending when the broker fails, and retries on the next kick', async () => {
    const { store, publisher, relay, add } = setup();
    add('e1', '2026-12-20T09:00:00Z');
    publisher.failing = true;

    await expect(relay.kick()).resolves.toBe(0);
    expect(store.outbox[0]?.publishedAt).toBeNull();

    publisher.failing = false;
    await expect(relay.kick()).resolves.toBe(1);
    expect(publisher.published).toHaveLength(1);
  });

  it('stops the round at the first failure so a later event never overtakes an earlier one', async () => {
    const { store, publisher, relay, add } = setup();
    add('e1', '2026-12-20T09:00:00Z');
    add('e2', '2026-12-20T09:01:00Z');
    publisher.failing = true;

    await relay.kick();

    expect(publisher.published).toEqual([]);
    expect(store.outbox.map((row) => row.publishedAt)).toEqual([null, null]);
  });

  it('never publishes an event again after it succeeded', async () => {
    const { publisher, relay, add } = setup();
    add('e1', '2026-12-20T09:00:00Z');

    await relay.kick();
    await relay.kick();

    expect(publisher.published).toHaveLength(1);
  });

  it('does nothing when there is nothing pending', async () => {
    const { publisher, relay } = setup();
    await expect(relay.kick()).resolves.toBe(0);
    expect(publisher.published).toEqual([]);
  });
});
