import { randomUUID } from 'node:crypto';

import { ROUTING_KEYS, createEnvelope, parseEvent } from '@echo-lingo/contracts';

import { PrismaMessageRepository } from '../src/persistence/message.repository';
import { PrismaOutboxRepository } from '../src/persistence/outbox.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import type { SessionRecord } from '../src/persistence/records';
import { PrismaSessionRepository } from '../src/persistence/session.repository';

// T061 (feature 003, US4): the Prisma adapters against a real, migrated conversation_db
// (`npm run test:int --workspace=conversation-svc`, run by the CI docker job after the
// conversation-db-migrate service). CONVERSATION_DB_TEST_URL is required.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

describe('conversation-svc Prisma repositories on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const messages = new PrismaMessageRepository(prisma);
  const outbox = new PrismaOutboxRepository(prisma);

  // The outbox relay publishes oldest first and stops at a row it cannot publish: the fake rows
  // written here (no `type`) must not stay in a database that a running service also reads.
  const written: string[] = [];
  afterAll(async () => {
    await prisma.outboxEvent.deleteMany({ where: { eventId: { in: written } } });
    await prisma.$disconnect();
  });

  const newSession = (userId = randomUUID()) =>
    sessions.create({ userId, mode: 'free', cefrLevel: 'B1', promptVersion: 'free@2' });

  const endedEvent = (session: SessionRecord) => {
    const eventId = randomUUID();
    written.push(eventId);
    return { eventId, type: 'session.ended', envelope: { eventId, sessionId: session.id } };
  };

  const outboxRowsOf = (sessionId: string) =>
    prisma.outboxEvent.findMany({
      where: { envelope: { path: ['sessionId'], equals: sessionId } },
    });

  it('ends a session once under concurrent End calls: one outbox row', async () => {
    const session = await newSession();
    await sessions.incrementTurnCount(session.id);
    const endedAt = new Date(session.startedAt.getTime() + 61_500);

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        sessions.end(session.id, session.userId, endedAt, endedEvent),
      ),
    );

    expect(results.filter((r) => r?.ended)).toHaveLength(1);
    for (const result of results) {
      expect(result?.session).toMatchObject({
        status: 'ended',
        endedAt,
        durationSec: 61,
        turnCount: 1,
      });
    }
    expect(await outboxRowsOf(session.id)).toHaveLength(1);

    const again = await sessions.end(session.id, session.userId, new Date(), endedEvent);
    expect(again).toMatchObject({ ended: false, session: { endedAt, durationSec: 61 } });
    expect(await outboxRowsOf(session.id)).toHaveLength(1);
  });

  it('a stored session.ended envelope reads back valid, as the publisher checks it', async () => {
    const session = await newSession();
    const real = (ended: SessionRecord) => {
      const envelope = createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId: ended.userId,
        sessionId: ended.id,
        mode: ended.mode,
        durationSec: ended.durationSec ?? 0,
        turnCount: ended.turnCount,
      });
      written.push(envelope.eventId);
      return { eventId: envelope.eventId, type: envelope.type, envelope };
    };
    await sessions.end(session.id, session.userId, new Date(), real);

    const rows = await prisma.outboxEvent.findMany({
      where: { envelope: { path: ['payload', 'sessionId'], equals: session.id } },
    });
    expect(rows).toHaveLength(1);
    expect(() => parseEvent(rows[0]?.envelope)).not.toThrow();
  });

  it('pending events come oldest first and leave once marked published', async () => {
    const first = await newSession();
    const second = await newSession();
    await sessions.end(first.id, first.userId, new Date(), endedEvent);
    await sessions.end(second.id, second.userId, new Date(), endedEvent);

    const pending = await outbox.pending(1_000);
    const ids = pending.map((row) => (row.envelope as { sessionId: string }).sessionId);
    expect(ids.indexOf(first.id)).toBeLessThan(ids.indexOf(second.id));

    const [row] = await outboxRowsOf(first.id);
    if (!row) throw new Error('no outbox row');
    await outbox.markPublished(row.eventId, new Date());
    const left = await outbox.pending(1_000);
    expect(left.some((r) => r.eventId === row.eventId)).toBe(false);
  });

  it('gives each message its own seq, in order, under concurrent appends', async () => {
    const session = await newSession();
    await Promise.all(
      Array.from({ length: 3 }, (_, i) =>
        messages.append(session.id, { author: 'learner', content: `m${i}`, state: 'complete' }),
      ),
    );
    const stored = await messages.listBySession(session.id);
    expect(stored.map((m) => m.seq)).toEqual([1, 2, 3]);
    expect((await messages.recent(session.id, 2)).map((m) => m.seq)).toEqual([2, 3]);
  });

  it('filters by owner: another learner neither finds, lists nor ends the session', async () => {
    const session = await newSession();
    const stranger = randomUUID();
    expect(await sessions.findOwned(session.id, stranger)).toBeNull();
    expect((await sessions.listOwned(stranger, { skip: 0, take: 20 })).total).toBe(0);
    expect(await sessions.end(session.id, stranger, new Date(), endedEvent)).toBeNull();
    expect((await sessions.findOwned(session.id, session.userId))?.status).toBe('open');
    expect(await outboxRowsOf(session.id)).toHaveLength(0);
  });
});
