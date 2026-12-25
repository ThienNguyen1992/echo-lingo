import { randomUUID } from 'node:crypto';

import {
  ErrorResponse,
  SessionDetail,
  SessionSummary,
  TurnStreamEvent,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_TRIGGERS } from '../src/llm/fake-llm.provider';
import { LlmProvider } from '../src/llm/llm-provider';
import type { LlmRequest } from '../src/llm/llm-provider';
import type { MistakeRecord } from '../src/persistence/records';

import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T018 (feature 009, US1/US2): a guided session moves through its stages by turns and by the
// service's clock, the feedback names stored mistakes, and the closing ends the session.

describe('guided session turns (e2e)', () => {
  let t: TestApp;
  let baseUrl: string;
  const userId = randomUUID();
  let requests: LlmRequest[];

  beforeAll(async () => {
    t = await createTestApp();
    baseUrl = await baseUrlOf(t.app);
  });

  afterAll(async () => {
    await t.close();
  });

  beforeEach(() => {
    requests = [];
    const llm = t.app.get(LlmProvider);
    const stream = llm.streamChat.bind(llm);
    jest.spyOn(llm, 'streamChat').mockImplementation((req, signal) => {
      requests.push(req);
      return stream(req, signal);
    });
  });

  afterEach(() => jest.restoreAllMocks());

  const http = () => request(t.app.getHttpServer());

  async function start(body: Record<string, unknown> = { mode: 'free' }): Promise<string> {
    const res = await http().post('/sessions').set(USER_ID_HEADER, userId).send(body).expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function say(id: string, text: string) {
    const res = await postTurn(baseUrl, userId, id, { text, voice: false });
    return parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
  }

  const hostCall = (id: string) =>
    fetch(`${baseUrl}/sessions/${id}/turns/host`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [USER_ID_HEADER]: userId },
      body: JSON.stringify({ voice: false }),
    });

  async function host(id: string) {
    const res = await hostCall(id);
    expect(res.status).toBe(200);
    return parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
  }

  async function read(id: string): Promise<SessionDetail> {
    const res = await http().get(`/sessions/${id}`).set(USER_ID_HEADER, userId).expect(200);
    return SessionDetail.parse(res.body);
  }

  const lastInstruction = () => requests.at(-1)?.systemInstruction ?? '';
  const planOf = (events: TurnStreamEvent[]) => {
    const mc = events.find((e) => e.event === 'mc');
    if (mc?.event !== 'mc') throw new Error('no mc event');
    return mc.data.plan;
  };

  function seedMistake(sessionId: string, over: Partial<MistakeRecord> = {}): MistakeRecord {
    const record = {
      id: randomUUID(),
      sessionId,
      messageId: randomUUID(),
      position: 0,
      kind: 'grammar',
      category: 'tense',
      changesMeaning: true,
      wrong: 'I goed to school',
      corrected: 'I went to school yesterday.',
      natural: 'I went to school.',
      explanationVi: 'Quá khứ của go là went.',
      mode: 'balanced',
      cardShown: true,
      dismissedAt: null,
      createdAt: new Date(),
      ...over,
    } as MistakeRecord;
    t.store.mistakes.push(record);
    return record;
  }

  describe('stages by turns', () => {
    it('runs greeting, two warm-up replies, then the main conversation', async () => {
      const id = await start();
      const first = await say(id, 'Hello there');
      expect(lastInstruction()).toContain('Stage: warm-up');
      expect(planOf(first)).toMatchObject({ stage: 'warmup', stageTurns: 1 });
      const second = await say(id, 'I am fine');
      expect(planOf(second)).toMatchObject({ stage: 'warmup', stageTurns: 2 });
      const third = await say(id, 'I like music');
      expect(lastInstruction()).toContain('Stage: main conversation');
      expect(planOf(third)).toMatchObject({ stage: 'main', stageTurns: 1, stageIndex: 2 });
    });

    it('sends the plan once, right before done', async () => {
      const id = await start();
      const events = await say(id, 'Hello there');
      const names = events.map((e) => e.event);
      expect(names.filter((n) => n === 'mc')).toHaveLength(1);
      expect(names.at(-1)).toBe('done');
      expect(names.at(-2)).toBe('mc');
    });

    it('skips the warm-up when the learner pressed the button', async () => {
      const id = await start();
      await http().post(`/sessions/${id}/mc/skip-warmup`).set(USER_ID_HEADER, userId).expect(200);
      const events = await say(id, 'Hello there');
      expect(lastInstruction()).toContain('Stage: main conversation');
      expect(planOf(events)).toMatchObject({ stage: 'main', warmupSkipped: true });
    });

    it('does not count a reply that failed after some text', async () => {
      const id = await start();
      await say(id, FAKE_TRIGGERS.FAIL_AFTER_TEXT);
      const detail = await read(id);
      expect(detail.plan).toMatchObject({ stage: 'warmup', stageTurns: 0 });
      const next = await say(id, 'Hello again');
      expect(planOf(next)).toMatchObject({ stage: 'warmup', stageTurns: 1 });
    });

    it('leaves a session from before the plan as it was: no stage, no mc event', async () => {
      const id = await start();
      const record = t.store.sessions.get(id);
      if (!record) throw new Error('missing session');
      record.plan = null;
      const events = await say(id, 'Hello there');
      expect(events.map((e) => e.event)).not.toContain('mc');
      expect(lastInstruction()).not.toContain('Stage:');
      expect(events.at(-1)?.event).toBe('done');
    });
  });

  describe('the last minute', () => {
    async function inWrapUp(lengthMin = 10): Promise<string> {
      const id = await start({ mode: 'free', lengthMin });
      await say(id, 'Hello there');
      await say(id, 'I am fine');
      await say(id, 'I like music');
      t.clock.advance(lengthMin * 60 - 30);
      return id;
    }

    it('writes the feedback from the stored mistakes, at most three, when the minute starts', async () => {
      const id = await inWrapUp();
      for (let i = 0; i < 5; i++) {
        seedMistake(id, { wrong: `wrong sentence ${i}`, corrected: `corrected sentence ${i}.` });
      }
      const events = await say(id, 'I think so');
      expect(planOf(events)).toMatchObject({ stage: 'feedback', stageIndex: 3 });
      const instruction = lastInstruction();
      expect(instruction).toContain('Stage: spoken feedback');
      expect(instruction.match(/wrong sentence \d/g)).toHaveLength(3);
    });

    it('says there is nothing to name when the learner made no stored mistake', async () => {
      const id = await inWrapUp();
      await say(id, 'I think so');
      expect(lastInstruction()).toContain('Stage: spoken feedback');
      expect(lastInstruction()).not.toContain('I goed');
    });

    it('makes the host turn due once the feedback is spoken, and refuses it before', async () => {
      const id = await inWrapUp();
      expect((await read(id)).plan?.hostTurnDue).toBe('feedback');
      await say(id, 'I think so');
      expect((await read(id)).plan?.hostTurnDue).toBe('closing');
    });

    it('speaks the feedback by itself when the learner stays silent', async () => {
      const id = await inWrapUp();
      seedMistake(id);
      const events = await host(id);
      expect(events.map((e) => e.event)).not.toContain('accepted');
      expect(planOf(events)).toMatchObject({ stage: 'feedback', stageTurns: 1 });
      expect(lastInstruction()).toContain('I goed to school');
      const messages = t.store.messagesOf(id);
      expect(messages.at(-1)?.author).toBe('partner');
      expect(messages.filter((m) => m.author === 'learner')).toHaveLength(3);
      expect((await read(id)).turnCount).toBe(3);
    });

    it('ends the session after the closing, with the practice sentence and an ended event', async () => {
      const id = await inWrapUp();
      seedMistake(id);
      await host(id);
      const closing = await host(id);
      expect(lastInstruction()).toContain('Stage: closing');
      expect(lastInstruction()).toContain('I went to school yesterday.');
      const names = closing.map((e) => e.event);
      expect(names.slice(-3)).toEqual(['mc', 'done', 'ended']);
      const ended = closing.at(-1);
      if (ended?.event !== 'ended') throw new Error('no ended event');
      expect(ended.data.turnCount).toBe(3);
      const summary = SessionSummary.parse(
        (await http().get(`/sessions/${id}`).set(USER_ID_HEADER, userId).expect(200)).body,
      );
      expect(summary.status).toBe('ended');
      expect(t.store.outbox.filter((row) => row.type === 'session.ended')).toHaveLength(1);
    });

    it('offers the sentence to practise once the closing stage is reached, and not before', async () => {
      const id = await inWrapUp();
      seedMistake(id);
      expect((await read(id)).plan?.practice).toBeNull();
      await host(id);
      expect((await read(id)).plan?.practice).toBeNull();
      const closing = await host(id);
      expect(planOf(closing).practice).toEqual({ text: 'I went to school yesterday.' });
    });

    it('has no sentence to practise when the learner made no stored mistake', async () => {
      const id = await inWrapUp();
      await host(id);
      const closing = await host(id);
      expect(planOf(closing).practice).toBeNull();
    });

    it('also ends after a learner message that arrives during the closing', async () => {
      const id = await inWrapUp(5);
      await say(id, 'I think so');
      const closing = await say(id, 'Thank you');
      expect(planOf(closing)).toMatchObject({ stage: 'closing', stageIndex: 4 });
      expect(closing.at(-1)?.event).toBe('ended');
      expect((await read(id)).status).toBe('ended');
    });

    it('keeps the session open when the closing reply was cut short', async () => {
      const id = await inWrapUp();
      await host(id);
      await say(id, FAKE_TRIGGERS.FAIL_AFTER_TEXT);
      const detail = await read(id);
      expect(detail.status).toBe('open');
      expect(detail.plan?.stage).toBe('closing');
    });

    it('refuses more turns once the session has ended', async () => {
      const id = await inWrapUp();
      await host(id);
      await host(id);
      const res = await postTurn(baseUrl, userId, id, { text: 'Hello?', voice: false });
      expect(res.status).toBe(409);
      expect(ErrorResponse.parse(await res.json()).code).toBe('SESSION_ENDED');
    });
  });

  describe('the host turn', () => {
    it('is refused with MC_NOT_DUE when the clock says it is not time', async () => {
      const id = await start();
      await say(id, 'Hello there');
      const res = await hostCall(id);
      expect(res.status).toBe(409);
      expect(ErrorResponse.parse(await res.json()).code).toBe('MC_NOT_DUE');
      expect(t.store.messagesOf(id).filter((m) => m.author === 'partner')).toHaveLength(2);
    });

    it('is refused with MC_NOT_ACTIVE for a session from before the plan', async () => {
      const id = await start();
      const record = t.store.sessions.get(id);
      if (!record) throw new Error('missing session');
      record.plan = null;
      const res = await hostCall(id);
      expect(res.status).toBe(409);
      expect(ErrorResponse.parse(await res.json()).code).toBe('MC_NOT_ACTIVE');
    });

    it('is a 404 for a session of another learner', async () => {
      const id = await start();
      const res = await fetch(`${baseUrl}/sessions/${id}/turns/host`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [USER_ID_HEADER]: randomUUID() },
        body: '{}',
      });
      expect(res.status).toBe(404);
    });
  });
});
