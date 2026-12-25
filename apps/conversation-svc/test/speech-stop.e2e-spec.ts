import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T066 (feature 004, US4): interrupting a spoken reply. The gateway closes the turn call when the
// learner presses the speak button or Stop (`turn:cancel`); the sentences not yet spoken must be
// neither made nor sent, and what was written is kept as a stopped reply.

describe('interrupting a spoken reply', () => {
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

  beforeEach(() => {
    t.speech.failSynthesis = false;
    t.speech.synthesisDelayMs = () => 0;
    t.speech.synthesized.length = 0;
  });

  async function startSession(): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  const partnerReplies = (sessionId: string) =>
    t.store.messagesOf(sessionId).filter((m) => m.author === 'partner' && m.seq > 1);

  /** Reads the stream until `enough` says so, then closes the call like the gateway does. */
  async function interruptAfter(
    sessionId: string,
    enough: (seen: ReturnType<typeof seenEvents>) => boolean,
  ) {
    const controller = new AbortController();
    const res = await postTurn(
      baseUrl,
      userId,
      sessionId,
      { text: 'tell me a long story', voice: true },
      controller.signal,
    );
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let received = '';
    while (!enough(seenEvents(received))) {
      const { value, done } = await reader.read();
      if (done) break;
      received += decoder.decode(value, { stream: true });
    }
    const abortedAt = Date.now();
    const before = seenEvents(received);
    controller.abort();
    return { abortedAt, before };
  }

  function seenEvents(received: string) {
    const whole = received.slice(0, received.lastIndexOf('\n\n') + 2);
    return parseSse(whole).map((e) => TurnStreamEvent.parse(e));
  }

  it('stops making and sending speech, and stores the text so far as stopped', async () => {
    // Each sentence takes a while to speak, so the interruption lands while later ones are open.
    t.speech.synthesisDelayMs = () => 120;
    const sessionId = await startSession();
    const { abortedAt, before } = await interruptAfter(
      sessionId,
      (events) => events.filter((e) => e.event === 'audio').length >= 1,
    );
    const heard = before.filter((e) => e.event === 'audio').length;
    const known = before.filter((e) => e.event === 'sentence').length;

    while (partnerReplies(sessionId).length === 0 && Date.now() - abortedAt < 1000) {
      await sleep(10);
    }
    const [stopped] = partnerReplies(sessionId);
    expect(stopped).toMatchObject({ state: 'stopped', errorCode: 'CANCELLED' });
    expect(Date.now() - abortedAt).toBeLessThan(1000);
    // Counted like a stopped reply of feature 003: the turn is not counted.
    expect(t.store.sessions.get(sessionId)?.turnCount).toBe(0);

    // The reply has 4 sentences: speech must not be asked for the ones written after the abort.
    const askedAtAbort = t.speech.synthesized.length;
    await sleep(400);
    expect(t.speech.synthesized.length).toBe(askedAtAbort);
    expect(askedAtAbort).toBeLessThan(4);
    expect(heard).toBeGreaterThanOrEqual(1);
    expect(known).toBeGreaterThanOrEqual(heard);
    // The stored text is what the model wrote before the abort, not the whole reply.
    expect(stopped?.content.endsWith('What would you do next?')).toBe(false);
  });

  it('accepts the next turn at once, so the learner can speak right after interrupting', async () => {
    t.speech.synthesisDelayMs = () => 120;
    const sessionId = await startSession();
    await interruptAfter(sessionId, (events) => events.some((e) => e.event === 'sentence'));
    await sleep(60);
    const res = await postTurn(baseUrl, userId, sessionId, { text: 'sorry, go on', voice: true });
    expect(res.status).toBe(200);
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
    expect(events.at(-1)?.event).toBe('done');
    // The new reply is whole: every sentence has its audio.
    expect(events.filter((e) => e.event === 'audio').length).toBe(
      events.filter((e) => e.event === 'sentence').length,
    );
  });
});
