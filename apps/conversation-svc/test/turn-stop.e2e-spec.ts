import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_TRIGGERS } from '../src/llm/fake-llm.provider';

import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T043 (feature 003, US2): Stop and model failures keep the right messages.

describe('turn stop and failures', () => {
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

  async function turn(sessionId: string, text: string) {
    const res = await postTurn(baseUrl, userId, sessionId, { text, voice: false });
    return parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
  }

  const partnerReplies = (sessionId: string) =>
    t.store.messagesOf(sessionId).filter((m) => m.author === 'partner' && m.seq > 1);

  it('closing the call mid-reply stores the partial text as stopped (CANCELLED) within 1 s', async () => {
    const sessionId = await startSession();
    const controller = new AbortController();
    const res = await postTurn(
      baseUrl,
      userId,
      sessionId,
      { text: 'tell me a long story' },
      controller.signal,
    );
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let received = '';
    while ((received.match(/event: delta/g) ?? []).length < 2) {
      const { value } = await reader.read();
      received += decoder.decode(value, { stream: true });
    }
    const shown = parseSse(received.slice(0, received.lastIndexOf('\n\n') + 2))
      .map((e) => TurnStreamEvent.parse(e))
      .map((e) => (e.event === 'delta' ? e.data.text : ''))
      .join('')
      .trim();

    const abortedAt = Date.now();
    controller.abort();
    while (partnerReplies(sessionId).length === 0 && Date.now() - abortedAt < 1000) {
      await sleep(10);
    }
    const [stopped] = partnerReplies(sessionId);
    expect(stopped).toMatchObject({ state: 'stopped', errorCode: 'CANCELLED' });
    expect(stopped?.content.startsWith(shown)).toBe(true);
    expect(Date.now() - abortedAt).toBeLessThan(1000);
    expect(t.store.sessions.get(sessionId)?.turnCount).toBe(0);
  });

  it('a failure before any text stores no reply and ends with error LLM_UNAVAILABLE', async () => {
    const sessionId = await startSession();
    const events = await turn(sessionId, `hi ${FAKE_TRIGGERS.UNAVAILABLE}`);
    expect(events.map((e) => e.event)).toEqual(['accepted', 'error']);
    expect(events[1]).toMatchObject({ data: { code: 'LLM_UNAVAILABLE' } });
    expect(partnerReplies(sessionId)).toEqual([]);
  });

  it('a failure after some text stores it as stopped, then ends with error', async () => {
    const sessionId = await startSession();
    const events = await turn(sessionId, FAKE_TRIGGERS.FAIL_AFTER_TEXT);
    expect(events.map((e) => e.event)).toEqual([
      'accepted',
      'delta',
      'delta',
      'delta',
      'mc',
      'done',
      'error',
    ]);
    const done = events[5];
    if (done?.event !== 'done') throw new Error('no done event');
    expect(done.data.message.state).toBe('stopped');
    expect(done.data.turnCount).toBe(0);
    expect(events[6]).toMatchObject({ data: { code: 'LLM_UNAVAILABLE' } });
    expect(partnerReplies(sessionId)).toEqual([
      expect.objectContaining({ state: 'stopped', errorCode: 'LLM_UNAVAILABLE' }),
    ]);
  });

  it.each([
    [FAKE_TRIGGERS.BLOCKED, 'LLM_BLOCKED'],
    [FAKE_TRIGGERS.RATE_LIMITED, 'LLM_RATE_LIMITED'],
  ])('maps %s to %s', async (trigger, code) => {
    const sessionId = await startSession();
    const events = await turn(sessionId, `hello ${trigger}`);
    expect(events.at(-1)).toMatchObject({ event: 'error', data: { code } });
  });

  it('the session accepts a new turn right after a stop', async () => {
    const sessionId = await startSession();
    const controller = new AbortController();
    const res = await postTurn(
      baseUrl,
      userId,
      sessionId,
      { text: 'long story please' },
      controller.signal,
    );
    await (res.body as ReadableStream<Uint8Array>).getReader().read();
    controller.abort();
    await sleep(50);
    const events = await turn(sessionId, 'ok, short answer');
    expect(events.at(-1)?.event).toBe('done');
  });
});
