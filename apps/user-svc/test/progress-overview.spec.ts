import { randomUUID } from 'node:crypto';

import { ROUTING_KEYS, createEnvelope } from '@echo-lingo/contracts';
import request from 'supertest';

import { LearnerProgress } from '../src/progress/progress.dto';
import { ProgressService } from '../src/progress/progress.service';
import { ReportProgressConsumer } from '../src/progress/report-progress.consumer';
import { SessionProgressConsumer } from '../src/progress/session-progress.consumer';
import { dayOf, shiftDay } from '../src/progress/vietnam-day';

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

function noonViet(day: string): Date {
  return new Date(`${day}T05:00:00.000Z`); // 12:00 Asia/Ho_Chi_Minh
}

describe('ReportProgressConsumer & GET /users/me/progress (FB-15, FB-16)', () => {
  let testApp: TestApp;
  let sessions: SessionProgressConsumer;
  let reports: ReportProgressConsumer;
  let service: ProgressService;

  beforeEach(async () => {
    testApp = await createTestApp();
    seedLearner(testApp, LEARNER_A);
    seedLearner(testApp, LEARNER_B);
    sessions = testApp.app.get(SessionProgressConsumer);
    reports = testApp.app.get(ReportProgressConsumer);
    service = testApp.app.get(ProgressService);
  });

  afterEach(async () => {
    await testApp.close();
  });

  it('weights WPM by session duration and deduplicates report_ready events', async () => {
    const today = dayOf(new Date());
    const at = noonViet(today);
    const s1 = randomUUID();
    const s2 = randomUUID();
    const sSilent = randomUUID();

    await sessions.onSessionEnded(
      createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        { userId: LEARNER_A, sessionId: s1, mode: 'free', durationSec: 60, turnCount: 4 },
        { occurredAt: at },
      ),
    );
    await sessions.onSessionEnded(
      createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        { userId: LEARNER_A, sessionId: s2, mode: 'topic', durationSec: 180, turnCount: 8 },
        { occurredAt: at },
      ),
    );
    await sessions.onSessionEnded(
      createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        { userId: LEARNER_A, sessionId: sSilent, mode: 'free', durationSec: 120, turnCount: 2 },
        { occurredAt: at },
      ),
    );

    const r1 = createEnvelope(
      ROUTING_KEYS.SESSION_REPORT_READY,
      { userId: LEARNER_A, sessionId: s1, wpm: 90, correctionCount: 1, pronunciationAvg: 80 },
      { occurredAt: at },
    );
    // Duplicate delivery of r1 must count once, and wpm=0 (silent/short) must not dilute WPM:
    await reports.onReportReady(r1);
    await reports.onReportReady(r1);
    await reports.onReportReady(
      createEnvelope(
        ROUTING_KEYS.SESSION_REPORT_READY,
        { userId: LEARNER_A, sessionId: s2, wpm: 130, correctionCount: 2, pronunciationAvg: 85 },
        { occurredAt: at },
      ),
    );
    await reports.onReportReady(
      createEnvelope(
        ROUTING_KEYS.SESSION_REPORT_READY,
        {
          userId: LEARNER_A,
          sessionId: sSilent,
          wpm: 0,
          correctionCount: 0,
          pronunciationAvg: null,
        },
        { occurredAt: at },
      ),
    );

    const overview = await service.readOverview(LEARNER_A, 7, at);
    // (90 * 60 + 130 * 180) / (60 + 180) = 120
    expect(overview.wpmAvg).toBe(120);
    expect(overview.totalSessions).toBe(3);
    expect(overview.totalMinutes).toBe(6);
  });

  it('returns 7 or 30 zero-filled days, streak, totals, WPM and pronunciation averages without leaking others', async () => {
    const today = dayOf(new Date());
    const yesterday = shiftDay(today, -1);
    const twoDaysAgo = shiftDay(today, -2);
    const s1 = randomUUID();
    const s2 = randomUUID();

    // Learner A practiced 2 days ago and yesterday (today still 0 -> streak = 2 kept!).
    await sessions.onSessionEnded(
      createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        { userId: LEARNER_A, sessionId: s1, mode: 'free', durationSec: 120, turnCount: 5 },
        { occurredAt: noonViet(twoDaysAgo) },
      ),
    );
    await sessions.onSessionEnded(
      createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        { userId: LEARNER_A, sessionId: s2, mode: 'free', durationSec: 240, turnCount: 6 },
        { occurredAt: noonViet(yesterday) },
      ),
    );
    await reports.onReportReady(
      createEnvelope(
        ROUTING_KEYS.SESSION_REPORT_READY,
        { userId: LEARNER_A, sessionId: s1, wpm: 100, correctionCount: 1, pronunciationAvg: null },
        { occurredAt: noonViet(twoDaysAgo) },
      ),
    );
    await reports.onReportReady(
      createEnvelope(
        ROUTING_KEYS.SESSION_REPORT_READY,
        { userId: LEARNER_A, sessionId: s2, wpm: 130, correctionCount: 2, pronunciationAvg: null },
        { occurredAt: noonViet(yesterday) },
      ),
    );
    await service.record(
      createEnvelope(
        ROUTING_KEYS.PRONUNCIATION_ASSESSED,
        {
          userId: LEARNER_A,
          category: 'th-sounds',
          overall: 80,
          accuracy: 82,
          fluency: 78,
          prosody: 80,
        },
        { occurredAt: noonViet(yesterday) },
      ),
    );

    // Learner B has completely separate data today — must never leak into Learner A.
    await sessions.onSessionEnded(
      createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        {
          userId: LEARNER_B,
          sessionId: randomUUID(),
          mode: 'topic',
          durationSec: 600,
          turnCount: 10,
        },
        { occurredAt: noonViet(today) },
      ),
    );
    await service.record(
      createEnvelope(
        ROUTING_KEYS.PRONUNCIATION_ASSESSED,
        {
          userId: LEARNER_B,
          category: 'vowels',
          overall: 30,
          accuracy: 30,
          fluency: 30,
          prosody: 30,
        },
        { occurredAt: noonViet(today) },
      ),
    );

    const res7 = await request(testApp.app.getHttpServer())
      .get('/users/me/progress?days=7')
      .set('x-user-id', LEARNER_A)
      .expect(200);
    expect(res7.headers['cache-control']).toBe('no-store');
    const body7 = LearnerProgress.parse(res7.body);
    expect(body7.days).toBe(7);
    expect(body7.series).toHaveLength(7);
    expect(body7.series.at(-1)).toEqual({
      day: today,
      minutes: 0,
      sessions: 0,
      wpmAvg: null,
      pronunciationAvg: null,
      pronunciationAttempts: 0,
    });
    expect(body7.streak).toBe(2);
    expect(body7.totalMinutes).toBe(6);
    expect(body7.totalSessions).toBe(2);
    // (100 * 120 + 130 * 240) / 360 = 120
    expect(body7.wpmAvg).toBe(120);
    expect(body7.pronunciationAvg).toBe(80);

    const res30 = await request(testApp.app.getHttpServer())
      .get('/users/me/progress?days=30')
      .set('x-user-id', LEARNER_A)
      .expect(200);
    const body30 = LearnerProgress.parse(res30.body);
    expect(body30.days).toBe(30);
    expect(body30.series).toHaveLength(30);
  });

  it('rejects days other than 7 or 30 with 400 and missing auth with 401', async () => {
    for (const invalid of ['14', '0', '-7', 'abc', '']) {
      await request(testApp.app.getHttpServer())
        .get(`/users/me/progress?days=${encodeURIComponent(invalid)}`)
        .set('x-user-id', LEARNER_A)
        .expect(400);
    }

    await request(testApp.app.getHttpServer()).get('/users/me/progress?days=7').expect(401);
  });
});
