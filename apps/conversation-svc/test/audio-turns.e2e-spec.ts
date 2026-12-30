import { randomUUID } from 'node:crypto';

import {
  AUDIO_MAX_BYTES,
  ErrorResponse,
  SessionDetail,
  TurnStreamEvent,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_TRIGGERS } from '../src/llm/fake-llm.provider';

import { postAudioTurn } from './support/audio';
import { baseUrlOf, parseSse } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T024 (feature 004, US1): a spoken turn is recognised, shown as the learner's message and answered.

describe('POST /sessions/:id/turns/audio', () => {
  let t: TestApp;
  let baseUrl: string;
  const userId = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    baseUrl = await baseUrlOf(t.app);
  });

  afterAll(async () => {
    await t.close();
  });

  async function startSession(user = userId): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, user)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function errorOf(res: Response, status: number): Promise<string> {
    expect(res.status).toBe(status);
    return ErrorResponse.parse(await res.json()).code;
  }

  it('stores what the learner said, not the ending recognition added', async () => {
    t.pronunciation.said.set('We watched a film', 'We watch a film');
    const res = await postAudioTurn(baseUrl, userId, await startSession(), 'say:We watched a film');
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
    expect(events[0]).toMatchObject({ data: { text: 'We watch a film' } });
    expect(events[1]).toMatchObject({ data: { learnerMessage: { content: 'We watch a film' } } });
  });

  it('streams transcript → accepted → delta… → done and stores the spoken message', async () => {
    const sessionId = await startSession();
    const res = await postAudioTurn(baseUrl, userId, sessionId, 'say:I like football');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));

    expect(events.map((e) => e.event).slice(0, 2)).toEqual(['transcript', 'accepted']);
    expect(events[0]).toMatchObject({ data: { text: 'I like football', durationMs: 1200 } });
    expect(events[1]).toMatchObject({
      data: { learnerMessage: { seq: 2, author: 'learner', content: 'I like football' } },
    });
    expect(events.filter((e) => e.event === 'delta').length).toBeGreaterThan(1);
    const done = events.at(-1);
    expect(done?.event).toBe('done');
    if (done?.event !== 'done') throw new Error('no done event');
    expect(done.data.turnCount).toBe(1);

    const [learner] = t.store.messagesOf(sessionId).filter((m) => m.author === 'learner');
    expect(learner).toMatchObject({
      content: 'I like football',
      audioDurationMs: 1200,
      words: [
        { word: 'I', start: 0, end: 0.35 },
        { word: 'like', start: 0.4, end: expect.closeTo(0.75, 5) as number },
        { word: 'football', start: expect.closeTo(0.8, 5) as number, end: expect.any(Number) },
      ],
    });
    const detail = SessionDetail.parse(
      (
        await request(t.app.getHttpServer())
          .get(`/sessions/${sessionId}`)
          .set(USER_ID_HEADER, userId)
          .expect(200)
      ).body,
    );
    expect(detail.turnCount).toBe(1);
    expect(detail.messages.map((m) => m.author)).toEqual(['partner', 'learner', 'partner']);
    // No recording is kept without the learner's consent.
    expect(detail.messages[1]).toMatchObject({ hasRecording: false, audioDurationMs: 1200 });
  });

  it('413 AUDIO_TOO_LARGE over 10 MB, and nothing is stored', async () => {
    const sessionId = await startSession();
    const res = await postAudioTurn(
      baseUrl,
      userId,
      sessionId,
      new Uint8Array(AUDIO_MAX_BYTES + 1024),
    );
    expect(await errorOf(res, 413)).toBe('AUDIO_TOO_LARGE');
    expect(t.store.messagesOf(sessionId)).toHaveLength(1);
  });

  it('422 AUDIO_INVALID for audio that cannot be decoded', async () => {
    const sessionId = await startSession();
    expect(await errorOf(await postAudioTurn(baseUrl, userId, sessionId, 'invalid'), 422)).toBe(
      'AUDIO_INVALID',
    );
    expect(t.store.messagesOf(sessionId)).toHaveLength(1);
  });

  it('503 STT_UNAVAILABLE when recognition is down, with nothing stored and the session still free', async () => {
    const sessionId = await startSession();
    expect(await errorOf(await postAudioTurn(baseUrl, userId, sessionId, 'fail'), 503)).toBe(
      'STT_UNAVAILABLE',
    );
    expect(t.store.messagesOf(sessionId)).toHaveLength(1);
    // The failed attempt did not leave the session "busy": the next one goes through.
    const retry = await postAudioTurn(baseUrl, userId, sessionId, 'say:hello again');
    expect(retry.status).toBe(200);
    await retry.text();
  });

  it('accepts a transcript over 1,000 characters (bounded by the 60 s limit, not TURN_TEXT_MAX)', async () => {
    const sessionId = await startSession();
    const long = Array.from({ length: 220 }, () => 'word').join(' ');
    expect(long.length).toBeGreaterThan(1000);
    const res = await postAudioTurn(baseUrl, userId, sessionId, `say:${long}`);
    expect(res.status).toBe(200);
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
    expect(events[1]).toMatchObject({ event: 'accepted' });
    expect(events.at(-1)?.event).toBe('done');
    expect(t.store.messagesOf(sessionId)[1]?.content).toBe(long);
  });

  it('409 REPLY_IN_PROGRESS for a second turn while a reply runs', async () => {
    const sessionId = await startSession();
    const first = await postAudioTurn(baseUrl, userId, sessionId, 'say:' + FAKE_TRIGGERS.SLOW);
    const reader = (first.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    const second = await postAudioTurn(baseUrl, userId, sessionId, 'say:me too');
    expect(await errorOf(second, 409)).toBe('REPLY_IN_PROGRESS');
    await reader.cancel();
  });

  it('404 for a session of another learner', async () => {
    const sessionId = await startSession();
    const res = await postAudioTurn(baseUrl, randomUUID(), sessionId, 'say:hello');
    expect(res.status).toBe(404);
  });

  it('409 SESSION_ENDED once the conversation has ended', async () => {
    const sessionId = await startSession();
    await request(t.app.getHttpServer())
      .post(`/sessions/${sessionId}/end`)
      .set(USER_ID_HEADER, userId)
      .expect(200);
    expect(await errorOf(await postAudioTurn(baseUrl, userId, sessionId, 'say:hello'), 409)).toBe(
      'SESSION_ENDED',
    );
  });
});
