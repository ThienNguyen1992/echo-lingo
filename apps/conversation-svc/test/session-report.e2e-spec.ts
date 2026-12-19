import { randomUUID } from 'node:crypto';

import {
  createEnvelope,
  ReadySessionReport,
  ROUTING_KEYS,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { SessionReportRepository } from '../src/persistence/session-report.repository';
import { ReportWorker } from '../src/reports/report.worker';
import { REPORT_WAIT_MS } from '../src/sessions/sessions.service';

import { VideoTurns } from './support/video-turns';

// FB-10 (feature 010): GET /sessions/:id/report answers 409 while open, 202 while pending, 200 when
// finished (ready or short), and 404 when the session belongs to another learner or does not exist,
// or when no report came within REPORT_WAIT_MS of the end (an older conversation, a dead-lettered one).
describe('GET /sessions/:id/report', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());

  it('returns 409 while the session is open and 404 for another learner or unknown id', async () => {
    const id = await v.session();
    await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(409);

    await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, randomUUID())
      .expect(404);

    await request(v.t.app.getHttpServer())
      .get('/sessions/not-a-uuid/report')
      .set(USER_ID_HEADER, v.userId)
      .expect(404);
  });

  it('returns 202 while pending, then 200 with the report once ReportWorker finishes', async () => {
    v.t.learners.pronunciationScore = 82.5;
    const id = await v.session();
    await v.turn(id, 'Yesterday I go to the supermarket.');
    await v.turn(id, 'I bought fresh apples and bananas.');
    await v.turn(id, 'We cooked a delicious dinner together.');

    await request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/end`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);

    const pending = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(202);
    expect(pending.body).toEqual({ sessionId: id, status: 'pending' });

    const worker = v.t.app.get(ReportWorker);
    await worker.onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId: v.userId,
        sessionId: id,
        mode: 'free',
        durationSec: 40,
        turnCount: 3,
      }),
    );

    const ready = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    expect(ready.body).toMatchObject({
      sessionId: id,
      status: 'ready',
      avgTurnWords: 6,
      avgPronunciationScore: 82.5,
    });
    expect(ready.body.vocabulary.length).toBeGreaterThan(0);
    // Report v2: the body is the shared contract, and the table is counted from the review items.
    const body = ReadySessionReport.parse(ready.body);
    const mistakes = body.reviewItems.filter((item) => item.kind === 'mistake');
    expect(mistakes.length).toBeGreaterThan(0);
    expect(body.pointsToPractise).toBe(mistakes.length);
    expect(Object.values(body.reviewTable).reduce((sum, n) => sum + n, 0)).toBe(mistakes.length);
    expect(body.reviewItems.some((item) => item.kind === 'word')).toBe(true);
    expect(body.practiceMinutes).toBeGreaterThanOrEqual(0);
    // Practice (phase 4): every listening sentence is a partner turn of this session, copied from it.
    const detail = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    const partnerTurns = new Map<string, string>(
      (detail.body.messages as Array<{ id: string; author: string; content: string }>)
        .filter((m) => m.author === 'partner')
        .map((m) => [m.id, m.content]),
    );
    expect(body.practice?.listening.length).toBeGreaterThanOrEqual(3);
    for (const item of body.practice?.listening ?? []) {
      expect(partnerTurns.get(item.messageId)).toBe(item.sentence);
    }
    expect(body.practice?.speakAgain?.targetPhrases.length).toBeGreaterThanOrEqual(2);
    expect(body.goalResults).toBeNull(); // a free talk has no learner-made topic
    expect(
      v.t.events.published.some(
        (e: unknown) => (e as { type?: string }).type === ROUTING_KEYS.SESSION_REPORT_READY,
      ),
    ).toBe(true);
  });

  it('lets only the owner read or retry an unavailable report (SC-006)', async () => {
    const id = await v.session();
    await v.turn(id, 'I like the sea.');
    await request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/end`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    await v.t.app.get(SessionReportRepository).markUnavailable(id, 'timeout');

    const own = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    expect(own.body).toEqual({ sessionId: id, status: 'unavailable', retriesLeft: 3 });

    const stranger = randomUUID();
    await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, stranger)
      .expect(404);
    await request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/report/retry`)
      .set(USER_ID_HEADER, stranger)
      .expect(404);
    // The stranger's press changed nothing: the owner still has all 3 tries.
    const after = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    expect(after.body.retriesLeft).toBe(3);
  });

  it('returns 404 once a conversation has waited too long for a report that never came', async () => {
    const id = await v.session();
    await v.turn(id, 'I like the sea.');
    await request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/end`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    const later = Date.now() + REPORT_WAIT_MS + 1000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(later);
    try {
      await request(v.t.app.getHttpServer())
        .get(`/sessions/${id}/report`)
        .set(USER_ID_HEADER, v.userId)
        .expect(404);
    } finally {
      clock.mockRestore();
    }
  });
});
