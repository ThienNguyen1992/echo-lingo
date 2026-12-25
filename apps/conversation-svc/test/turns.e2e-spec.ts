import { randomUUID } from 'node:crypto';

import {
  ErrorResponse,
  SessionDetail,
  TurnStreamEvent,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_TRIGGERS } from '../src/llm/fake-llm.provider';

import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T024 (feature 003, US1): one learner turn streamed as SSE.

describe('POST /sessions/:id/turns', () => {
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

  async function startSession(): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function errorOf(res: Response, status: number): Promise<string> {
    expect(res.status).toBe(status);
    return ErrorResponse.parse(await res.json()).code;
  }

  it('streams accepted → delta… → done and stores both messages in order', async () => {
    const sessionId = await startSession();
    const res = await postTurn(baseUrl, userId, sessionId, { text: '  I like football  ' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));

    expect(events[0]).toMatchObject({
      event: 'accepted',
      data: { learnerMessage: { seq: 2, author: 'learner', content: 'I like football' } },
    });
    const deltas = events.filter((e) => e.event === 'delta');
    expect(deltas.length).toBeGreaterThan(1);
    const done = events.at(-1);
    expect(done?.event).toBe('done');
    if (done?.event !== 'done') throw new Error('no done event');
    expect(done.data.turnCount).toBe(1);
    expect(done.data.message).toMatchObject({ seq: 3, author: 'partner', state: 'complete' });
    expect(done.data.message.content).toBe(
      deltas
        .map((d) => (d.event === 'delta' ? d.data.text : ''))
        .join('')
        .trim(),
    );

    const detail = SessionDetail.parse(
      (
        await request(t.app.getHttpServer())
          .get(`/sessions/${sessionId}`)
          .set(USER_ID_HEADER, userId)
          .expect(200)
      ).body,
    );
    expect(detail.messages.map((m) => [m.seq, m.author])).toEqual([
      [1, 'partner'],
      [2, 'learner'],
      [3, 'partner'],
    ]);
    expect(detail.turnCount).toBe(1);
  });

  it('400 VALIDATION_FAILED for empty, blank or 1,001-character text; nothing stored', async () => {
    const sessionId = await startSession();
    for (const text of ['', '   ', 'a'.repeat(1001)]) {
      expect(await errorOf(await postTurn(baseUrl, userId, sessionId, { text }), 400)).toBe(
        'VALIDATION_FAILED',
      );
    }
    expect(t.store.messagesOf(sessionId)).toHaveLength(1);
  });

  it('409 REPLY_IN_PROGRESS for a second turn while a reply runs (FR-005)', async () => {
    const sessionId = await startSession();
    const controller = new AbortController();
    const first = await postTurn(
      baseUrl,
      userId,
      sessionId,
      { text: 'tell me a long story' },
      controller.signal,
    );
    expect(first.status).toBe(200);
    const second = await postTurn(baseUrl, userId, sessionId, { text: 'hello?' });
    expect(await errorOf(second, 409)).toBe('REPLY_IN_PROGRESS');
    controller.abort();
  });

  it('404 for a foreign or missing session; 409 SESSION_ENDED for an ended one', async () => {
    const sessionId = await startSession();
    expect(
      await errorOf(await postTurn(baseUrl, randomUUID(), sessionId, { text: 'hi' }), 404),
    ).toBe('NOT_FOUND');
    expect(await errorOf(await postTurn(baseUrl, userId, randomUUID(), { text: 'hi' }), 404)).toBe(
      'NOT_FOUND',
    );
    const stored = t.store.sessions.get(sessionId);
    if (stored) stored.status = 'ended';
    expect(await errorOf(await postTurn(baseUrl, userId, sessionId, { text: 'hi' }), 409)).toBe(
      'SESSION_ENDED',
    );
  });

  it('ends with an error event when the model fails; the learner message stays', async () => {
    const sessionId = await startSession();
    const res = await postTurn(baseUrl, userId, sessionId, { text: `hi ${FAKE_TRIGGERS.BLOCKED}` });
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
    expect(events.map((e) => e.event)).toEqual(['accepted', 'error']);
    expect(events[1]).toMatchObject({ data: { code: 'LLM_BLOCKED' } });
    expect(t.store.messagesOf(sessionId).map((m) => m.author)).toEqual(['partner', 'learner']);
    expect(t.store.sessions.get(sessionId)?.turnCount).toBe(0);
  });
});
