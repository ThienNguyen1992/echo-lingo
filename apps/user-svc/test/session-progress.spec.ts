import { randomUUID } from 'node:crypto';

import { ROUTING_KEYS, createEnvelope } from '@echo-lingo/contracts';

import { ProgressRepository } from '../src/persistence/progress.repository';
import { SessionProgressConsumer } from '../src/progress/session-progress.consumer';

import type { TestApp } from './support/test-app';
import { createTestApp } from './support/test-app';

const LEARNER_A = '11111111-1111-4111-8111-111111111111';
const LEARNER_B = '22222222-2222-4222-8222-222222222222';

function seedLearner(testApp: TestApp, id: string): void {
  const now = new Date('2026-12-01T00:00:00.000Z');
  testApp.store.users.set(id, {
    id,
    email: `${id}@example.test`,
    passwordHash: null,
    emailVerified: true,
    passwordChangedAt: null,
    createdAt: now,
  });
}

function sessionEndedEvent(
  userId: string,
  overrides: { eventId?: string; durationSec?: number; occurredAt?: string } = {},
) {
  const envelope = createEnvelope(
    ROUTING_KEYS.SESSION_ENDED,
    {
      userId,
      sessionId: randomUUID(),
      mode: 'free',
      durationSec: overrides.durationSec ?? 120,
      turnCount: 6,
    },
    overrides.occurredAt ? { occurredAt: new Date(overrides.occurredAt) } : undefined,
  );
  return overrides.eventId ? { ...envelope, eventId: overrides.eventId } : envelope;
}

describe('user-svc session progress consumer (FB-13, FB-26)', () => {
  let testApp: TestApp;
  let consumer: SessionProgressConsumer;
  let progress: ProgressRepository;

  beforeEach(async () => {
    testApp = await createTestApp();
    seedLearner(testApp, LEARNER_A);
    seedLearner(testApp, LEARNER_B);
    consumer = testApp.app.get(SessionProgressConsumer);
    progress = testApp.app.get(ProgressRepository);
  });

  afterEach(async () => {
    await testApp.close();
  });

  it('ignores duplicate deliveries of the same eventId', async () => {
    const event = sessionEndedEvent(LEARNER_A, {
      eventId: randomUUID(),
      durationSec: 180,
      occurredAt: '2026-12-15T10:00:00.000Z',
    });

    await consumer.onSessionEnded(event);
    await consumer.onSessionEnded(event);

    expect(await progress.readDailySummary(LEARNER_A, '2026-12-15')).toEqual({
      day: '2026-12-15',
      minutes: 3,
      sessions: 1,
    });
  });

  it('accumulates minutes and session count for two sessions on the same day', async () => {
    await consumer.onSessionEnded(
      sessionEndedEvent(LEARNER_A, {
        durationSec: 120,
        occurredAt: '2026-12-15T02:00:00.000Z', // 09:00 Asia/Ho_Chi_Minh
      }),
    );
    await consumer.onSessionEnded(
      sessionEndedEvent(LEARNER_A, {
        durationSec: 90,
        occurredAt: '2026-12-15T13:00:00.000Z', // 20:00 Asia/Ho_Chi_Minh
      }),
    );

    expect(await progress.readDailySummary(LEARNER_A, '2026-12-15')).toEqual({
      day: '2026-12-15',
      minutes: 3.5,
      sessions: 2,
    });
    expect(await progress.readDailySummary(LEARNER_B, '2026-12-15')).toEqual({
      day: '2026-12-15',
      minutes: 0,
      sessions: 0,
    });
  });

  it('splits a session crossing Vietnam midnight (17:00Z = 00:00 ICT) onto separate days', async () => {
    // 23:59 ICT on 2026-12-15 (UTC date is still 2026-12-15)
    await consumer.onSessionEnded(
      sessionEndedEvent(LEARNER_A, {
        durationSec: 300,
        occurredAt: '2026-12-15T16:59:00.000Z',
      }),
    );
    // 00:01 ICT on 2026-12-16 (UTC date is STILL 2026-12-15!)
    await consumer.onSessionEnded(
      sessionEndedEvent(LEARNER_A, {
        durationSec: 240,
        occurredAt: '2026-12-15T17:01:00.000Z',
      }),
    );

    expect(await progress.readDailySummary(LEARNER_A, '2026-12-15')).toEqual({
      day: '2026-12-15',
      minutes: 5,
      sessions: 1,
    });
    expect(await progress.readDailySummary(LEARNER_A, '2026-12-16')).toEqual({
      day: '2026-12-16',
      minutes: 4,
      sessions: 1,
    });
  });
});
