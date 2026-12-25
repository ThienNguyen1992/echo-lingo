import { randomUUID } from 'node:crypto';

import { ROUTING_KEYS, createEnvelope } from '@echo-lingo/contracts';

import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaProgressRepository } from '../src/persistence/progress.repository';
import { ProgressService } from '../src/progress/progress.service';

const dbUrl = process.env['USER_DB_TEST_URL'];
if (!dbUrl) {
  throw new Error('USER_DB_TEST_URL is required to run session-progress.int-spec.ts');
}

function endedEnvelope(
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
      turnCount: 4,
    },
    overrides.occurredAt ? { occurredAt: new Date(overrides.occurredAt) } : undefined,
  );
  return overrides.eventId ? { ...envelope, eventId: overrides.eventId } : envelope;
}

describe('PrismaProgressRepository session progress (integration)', () => {
  const prisma = new PrismaService({ USER_DB_URL: dbUrl });
  const repo = new PrismaProgressRepository(prisma);
  const service = new ProgressService(repo);
  const createdUsers: string[] = [];
  const createdEvents: string[] = [];

  async function learner(): Promise<string> {
    const id = randomUUID();
    await prisma.user.create({
      data: { id, email: `sp-${id}@example.test` },
    });
    createdUsers.push(id);
    return id;
  }

  afterAll(async () => {
    if (createdEvents.length > 0) {
      await prisma.processedEvent.deleteMany({ where: { eventId: { in: createdEvents } } });
    }
    if (createdUsers.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    }
    await prisma.$disconnect();
  });

  it('deduplicates duplicate eventIds and accumulates minutes and sessions per Vietnam day', async () => {
    const id = await learner();
    const first = endedEnvelope(id, {
      eventId: randomUUID(),
      durationSec: 120,
      occurredAt: '2026-12-15T16:59:00.000Z', // 23:59 ICT on 2026-12-15
    });
    const second = endedEnvelope(id, {
      eventId: randomUUID(),
      durationSec: 90,
      occurredAt: '2026-12-15T08:00:00.000Z', // 15:00 ICT on 2026-12-15
    });
    const afterMidnight = endedEnvelope(id, {
      eventId: randomUUID(),
      durationSec: 240,
      occurredAt: '2026-12-15T17:01:00.000Z', // 00:01 ICT on 2026-12-16
    });
    createdEvents.push(first.eventId, second.eventId, afterMidnight.eventId);

    expect(await service.recordSession(first)).toBe('recorded');
    expect(await service.recordSession(first)).toBe('duplicate');
    expect(await service.recordSession(second)).toBe('recorded');
    expect(await service.recordSession(afterMidnight)).toBe('recorded');

    expect(await repo.readDailySummary(id, '2026-12-15')).toEqual({
      day: '2026-12-15',
      minutes: 3.5,
      sessions: 2,
    });
    expect(await repo.readDailySummary(id, '2026-12-16')).toEqual({
      day: '2026-12-16',
      minutes: 4,
      sessions: 1,
    });
  });

  it('computes duration-weighted WPM and 7-day progress overview with zero-filled days on PostgreSQL', async () => {
    const id = await learner();
    const other = await learner();
    const s1 = randomUUID();
    const s2 = randomUUID();

    const ended1 = createEnvelope(
      ROUTING_KEYS.SESSION_ENDED,
      { userId: id, sessionId: s1, mode: 'free', durationSec: 60, turnCount: 4 },
      { occurredAt: new Date('2026-12-15T05:00:00.000Z') },
    );
    const ended2 = createEnvelope(
      ROUTING_KEYS.SESSION_ENDED,
      { userId: id, sessionId: s2, mode: 'topic', durationSec: 180, turnCount: 8 },
      { occurredAt: new Date('2026-12-16T05:00:00.000Z') },
    );
    const rep1 = createEnvelope(
      ROUTING_KEYS.SESSION_REPORT_READY,
      { userId: id, sessionId: s1, wpm: 100, correctionCount: 1, pronunciationAvg: null },
      { occurredAt: new Date('2026-12-15T05:01:00.000Z') },
    );
    const rep2 = createEnvelope(
      ROUTING_KEYS.SESSION_REPORT_READY,
      { userId: id, sessionId: s2, wpm: 140, correctionCount: 2, pronunciationAvg: null },
      { occurredAt: new Date('2026-12-16T05:01:00.000Z') },
    );
    const otherEnded = createEnvelope(
      ROUTING_KEYS.SESSION_ENDED,
      { userId: other, sessionId: randomUUID(), mode: 'free', durationSec: 600, turnCount: 10 },
      { occurredAt: new Date('2026-12-17T05:00:00.000Z') },
    );
    createdEvents.push(
      ended1.eventId,
      ended2.eventId,
      rep1.eventId,
      rep2.eventId,
      otherEnded.eventId,
    );

    await service.recordSession(ended1);
    await service.recordSession(ended2);
    await service.recordReport(rep1);
    await service.recordReport(rep1); // duplicate ignored
    await service.recordReport(rep2);
    await service.recordSession(otherEnded);

    // Query on Dec 17 ICT (Dec 16 was practised -> streak = 2 kept even though today is 0)
    const overview = await service.readOverview(id, 7, new Date('2026-12-17T05:00:00.000Z'));
    expect(overview.days).toBe(7);
    expect(overview.streak).toBe(2);
    expect(overview.totalMinutes).toBe(4);
    expect(overview.totalSessions).toBe(2);
    // (100 * 60 + 140 * 180) / 240 = 130
    expect(overview.wpmAvg).toBe(130);
    expect(overview.series).toHaveLength(7);
    expect(overview.series.at(-1)?.sessions).toBe(0);
  });
});
