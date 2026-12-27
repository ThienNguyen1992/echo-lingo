import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { PronunciationProgress, PronunciationSounds } from '@echo-lingo/contracts';
import type { EventEnvelope } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import { dayOf, ProgressService } from '../src/progress/progress.service';
import { PronunciationProgressConsumer } from '../src/progress/pronunciation-progress.consumer';

import { InMemoryProgressRepository } from './support/in-memory-repositories';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T070 (feature 008, US5): pronunciation attempts feed the day's numbers and each group's latest
// score, counted once; a learner reads only their own. The database adapter has its own
// integration test (pronunciation-progress.int-spec.ts).

const NOW = new Date('2026-12-15T05:00:00.000Z'); // 12:00 in Vietnam

function event(
  userId: string,
  overrides: { overall?: number; category?: string; occurredAt?: string; eventId?: string } = {},
): EventEnvelope<'pronunciation.assessed'> {
  const overall = overrides.overall ?? 70;
  return {
    eventId: overrides.eventId ?? randomUUID(),
    type: 'pronunciation.assessed',
    version: 1,
    occurredAt: overrides.occurredAt ?? NOW.toISOString(),
    payload: {
      userId,
      category: overrides.category ?? 'th-sounds',
      overall,
      accuracy: Math.max(0, overall - 2),
      fluency: Math.min(100, overall + 2),
      prosody: Math.max(0, overall - 5),
    },
  };
}

describe('pronunciation progress', () => {
  let testApp: TestApp;
  let service: ProgressService;
  let consumer: PronunciationProgressConsumer;
  let learner: string;
  let other: string;

  beforeEach(async () => {
    testApp = await createTestApp();
    service = new ProgressService(new InMemoryProgressRepository(testApp.store));
    consumer = new PronunciationProgressConsumer(service);
    const make = async () => {
      const res = await request(testApp.app.getHttpServer())
        .post('/auth/register')
        .send({ email: `p-${randomUUID().slice(0, 8)}@example.com`, password: 'password-123' })
        .expect(201);
      return res.body.user.id as string;
    };
    learner = await make();
    other = await make();
  });

  afterEach(() => testApp.close());

  const withSounds = (userId: string, sounds: [string, string][], eventId?: string) => {
    const base = event(userId, eventId ? { eventId } : {});
    const list = sounds.map(([expected, heard]) => ({ expected, heard }));
    return { ...base, payload: { ...base.payload, sounds: list } };
  };

  it('keeps each sound as counts, once per event, and only for its learner', async () => {
    const attempt = withSounds(learner, [
      ['θ', 't'],
      ['θ', 'θ'],
      ['θ', 't'],
      ['θ', 's'],
      ['s', ''],
    ]);
    await consumer.onAssessed(attempt);
    await consumer.onAssessed(attempt);
    expect(PronunciationSounds.parse(await service.readSounds(learner)).sounds).toEqual(
      expect.arrayContaining([
        {
          phone: 'θ',
          total: 4,
          correct: 1,
          confusions: [
            { heard: 't', count: 2 },
            { heard: 's', count: 1 },
          ],
        },
        { phone: 's', total: 1, correct: 0, confusions: [{ heard: '', count: 1 }] },
      ]),
    );
    expect(await service.readSounds(other)).toEqual({ sounds: [] });
  });

  it('the 21st outcome of a sound drops the oldest', async () => {
    await consumer.onAssessed(withSounds(learner, [['s', '']]));
    for (let i = 0; i < 20; i += 1) await consumer.onAssessed(withSounds(learner, [['s', 's']]));
    const [stat] = (await service.readSounds(learner)).sounds;
    expect(stat).toEqual({ phone: 's', total: 20, correct: 20, confusions: [] });
  });

  it('GET /users/me/pronunciation-sounds answers the learner of the header, uncached', async () => {
    const res = await request(testApp.app.getHttpServer())
      .get('/users/me/pronunciation-sounds')
      .set('x-user-id', learner)
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ sounds: [] });
  });

  it('three attempts give 3 attempts and their exact average', async () => {
    for (const overall of [60, 70, 95]) await consumer.onAssessed(event(learner, { overall }));
    const progress = await service.read(learner, NOW);
    expect(progress.today).toEqual({ day: '2026-12-15', attempts: 3, average: 75 });
  });

  it('the running average stays exact over many attempts', async () => {
    const scores = Array.from({ length: 40 }, (_, i) => (i * 7) % 101);
    for (const overall of scores) await consumer.onAssessed(event(learner, { overall }));
    const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    const { today } = await service.read(learner, NOW);
    expect(today.attempts).toBe(40);
    expect(today.average).toBeCloseTo(mean, 9);
  });

  it('logs the event id and the outcome only: no learner, group or score', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      const handled = event(learner, { overall: 83, category: 'sh-vs-s' });
      await consumer.onAssessed(handled);
      await consumer.onAssessed(handled);
      const lines = log.mock.calls.map((call) => JSON.stringify(call));
      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain('"outcome":"recorded"');
      expect(lines[1]).toContain('"outcome":"duplicate"');
      for (const line of lines) {
        expect(line).toContain(handled.eventId);
        for (const private_ of [learner, 'sh-vs-s', 'overall', '83']) {
          // Without the random event id, which can hold "83" by chance.
          expect(line.replace(handled.eventId, '')).not.toContain(private_);
        }
      }
    } finally {
      log.mockRestore();
    }
  });

  it('the same event delivered twice is counted once', async () => {
    const once = event(learner, { overall: 80 });
    await consumer.onAssessed(once);
    await consumer.onAssessed(once);
    expect(await service.record(once)).toBe('duplicate');
    expect((await service.read(learner, NOW)).today.attempts).toBe(1);
  });

  it('keeps the latest score of each group, and an older event never overwrites it', async () => {
    await consumer.onAssessed(event(learner, { overall: 50, occurredAt: '2026-12-15T04:00:00Z' }));
    await consumer.onAssessed(event(learner, { overall: 90, occurredAt: '2026-12-15T05:00:00Z' }));
    await consumer.onAssessed(event(learner, { overall: 10, occurredAt: '2026-12-15T03:00:00Z' }));
    await consumer.onAssessed(event(learner, { overall: 66, category: 'final-consonants' }));
    const { groups } = await service.read(learner, NOW);
    expect(groups.map((g) => [g.category, g.overall])).toEqual([
      ['th-sounds', 90],
      ['final-consonants', 66],
    ]);
    expect(groups[0]?.scoredAt).toBe('2026-12-15T05:00:00.000Z');
    // The late, older event still counts as an attempt of the day.
    expect((await service.read(learner, NOW)).today.attempts).toBe(4);
  });

  it('an event for a deleted learner is skipped, not an error', async () => {
    const outcome = await service.record(event(randomUUID()));
    expect(outcome).toBe('skipped');
    await expect(consumer.onAssessed(event(randomUUID()))).resolves.toBeUndefined();
  });

  it('the day is the calendar day in Vietnam, not in UTC', () => {
    expect(dayOf(new Date('2026-12-15T16:59:59Z'))).toBe('2026-12-15');
    expect(dayOf(new Date('2026-12-15T17:00:00Z'))).toBe('2026-12-16');
  });

  it("yesterday's attempts do not count for today", async () => {
    await consumer.onAssessed(event(learner, { occurredAt: '2026-12-14T05:00:00Z' }));
    const progress = await service.read(learner, NOW);
    expect(progress.today).toEqual({ day: '2026-12-15', attempts: 0, average: null });
    expect(progress.groups).toHaveLength(1); // the group's latest score is kept
  });

  describe('GET /users/me/pronunciation-progress', () => {
    const get = (id: string) =>
      request(testApp.app.getHttpServer())
        .get('/users/me/pronunciation-progress')
        .set('x-user-id', id);

    it('a learner without attempts gets average null and no groups', async () => {
      const res = await get(learner).expect(200);
      const body = PronunciationProgress.parse(res.body);
      expect(body.today.attempts).toBe(0);
      expect(body.today.average).toBeNull();
      expect(body.groups).toEqual([]);
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('returns only the caller’s rows', async () => {
      const repository = new InMemoryProgressRepository(testApp.store);
      const record = new ProgressService(repository);
      await record.record(event(learner, { overall: 88, occurredAt: new Date().toISOString() }));
      await record.record(event(other, { overall: 33, category: 'final-consonants' }));

      // The app's own repository is the in-memory one over the same store.
      const mine = PronunciationProgress.parse((await get(learner).expect(200)).body);
      expect(mine.groups.map((g) => g.category)).toEqual(['th-sounds']);
      expect(mine.today.attempts).toBe(1);
      const theirs = PronunciationProgress.parse((await get(other).expect(200)).body);
      expect(theirs.groups.map((g) => g.category)).toEqual(['final-consonants']);
    });

    it('needs a signed-in learner: no x-user-id is refused', async () => {
      await request(testApp.app.getHttpServer())
        .get('/users/me/pronunciation-progress')
        .expect(401);
    });
  });
});
