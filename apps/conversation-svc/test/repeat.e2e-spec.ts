import { randomUUID } from 'node:crypto';

import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { LlmProvider } from '../src/llm/llm-provider';
import { MOVE_CLOSER_PHRASE, REPEAT_PHRASES } from '../src/speech/repeat-phrases';

import { postAudioTurn } from './support/audio';
import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T058 (feature 004, US3): a recording that is not understood gets a temporary "please repeat".

describe('not understood recordings', () => {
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
    t.speech.synthesized.length = 0;
    t.speech.failSynthesis = false;
  });

  async function startSession(): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function spoken(sessionId: string, recording: string, voice?: boolean) {
    const res = await postAudioTurn(baseUrl, userId, sessionId, recording, { voice });
    expect(res.status).toBe(200);
    return parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
  }

  const detail = async (sessionId: string) =>
    SessionDetail.parse(
      (
        await request(t.app.getHttpServer())
          .get(`/sessions/${sessionId}`)
          .set(USER_ID_HEADER, userId)
          .expect(200)
      ).body,
    );

  it('silence gives only a repeat event: nothing stored, no model call, no turn counted', async () => {
    const sessionId = await startSession();
    const llmCalls = jest.spyOn(t.app.get(LlmProvider), 'streamChat');
    const events = await spoken(sessionId, 'silence');

    expect(events.map((e) => e.event)).toEqual(['repeat']);
    const [repeat] = events;
    if (repeat?.event !== 'repeat') throw new Error('no repeat event');
    expect(REPEAT_PHRASES).toContain(repeat.data.text);
    expect(repeat.data).toMatchObject({ attempts: 1, mime: 'audio/ogg' });
    expect(repeat.data.audioBase64).toBe(
      Buffer.from(`audio:${repeat.data.text}`).toString('base64'),
    );
    expect(llmCalls).not.toHaveBeenCalled();
    llmCalls.mockRestore();

    const stored = await detail(sessionId);
    expect(stored.messages.map((m) => m.author)).toEqual(['partner']); // just the opener
    expect(stored.turnCount).toBe(0);
  });

  it('a clip the recogniser is unsure of (e.g. not English) also gets a request to repeat', async () => {
    const sessionId = await startSession();
    const events = await spoken(sessionId, 'unclear:bonjour tout le monde');
    expect(events.map((e) => e.event)).toEqual(['repeat']);
    expect((await detail(sessionId)).messages).toHaveLength(1);
  });

  it('the third miss in a row asks to move closer or type; phrases vary and stay short', async () => {
    const sessionId = await startSession();
    const notices = [];
    for (let i = 0; i < 3; i += 1) {
      const [event] = await spoken(sessionId, 'silence');
      if (event?.event !== 'repeat') throw new Error('no repeat event');
      notices.push(event.data);
    }
    expect(notices.map((n) => n.attempts)).toEqual([1, 2, 3]);
    expect(notices[2]?.text).toBe(MOVE_CLOSER_PHRASE);
    expect(notices[1]?.text).not.toBe(notices[0]?.text);
    for (const notice of notices) {
      expect(notice.text.split(/(?<=[.?!])\s+/).length).toBeLessThanOrEqual(2);
    }
  });

  it('an understood recording or a typed message starts the count again', async () => {
    const sessionId = await startSession();
    await spoken(sessionId, 'silence');
    await spoken(sessionId, 'silence');
    const understood = await spoken(sessionId, 'say:I am here now');
    expect(understood.map((e) => e.event)).toContain('accepted');
    const [again] = await spoken(sessionId, 'silence');
    expect(again).toMatchObject({ data: { attempts: 1 } });

    await spoken(sessionId, 'silence');
    const typed = await postTurn(baseUrl, userId, sessionId, { text: 'I will type', voice: false });
    await typed.text();
    const [afterTyping] = await spoken(sessionId, 'silence');
    expect(afterTyping).toMatchObject({ data: { attempts: 1 } });
  });

  it('then speaking clearly continues the conversation normally', async () => {
    const sessionId = await startSession();
    await spoken(sessionId, 'silence');
    const events = await spoken(sessionId, 'say:I like football');
    expect(events.at(-1)?.event).toBe('done');
    const stored = await detail(sessionId);
    expect(stored.turnCount).toBe(1);
    expect(stored.messages.map((m) => m.author)).toEqual(['partner', 'learner', 'partner']);
  });

  it('sends no audio with voice: false and makes no speech call', async () => {
    const sessionId = await startSession();
    const [event] = await spoken(sessionId, 'silence', false);
    expect(event).toMatchObject({ event: 'repeat', data: { audioBase64: null } });
    expect(t.speech.synthesized).toEqual([]);
  });

  it('still asks to repeat, as text, when speech cannot be made', async () => {
    t.speech.failSynthesis = true;
    const [event] = await spoken(await startSession(), 'silence');
    expect(event).toMatchObject({ event: 'repeat', data: { audioBase64: null } });
  });

  it('is gone after a reload: nothing was stored', async () => {
    const sessionId = await startSession();
    await spoken(sessionId, 'silence');
    const reloaded = await detail(sessionId);
    expect(reloaded.messages.every((m) => m.author === 'partner')).toBe(true);
    expect(reloaded.messages).toHaveLength(1);
  });
});
