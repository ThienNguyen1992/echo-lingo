import { randomUUID } from 'node:crypto';

import { createEnvelope, ROUTING_KEYS, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import type { CreateSessionRequest } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import { FAKE_OPENER } from '../src/llm/fake-llm.provider';
import { LlmProvider } from '../src/llm/llm-provider';
import type { LlmRequest } from '../src/llm/llm-provider';
import { MemoryRepository } from '../src/memory/memory.repository';
import { MemoryWorker } from '../src/memory/memory.worker';

import { parseSse } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T031, T032 (feature 016): one session tells facts, the next one uses the fitting one (US1), and the
// same talk without the text vectors ends without an error (US4, SC-006).

const FACTS = ['I like green tea.', 'I have a cat called Miu.', 'I want to work in Japan.'];
const RULES = '## What you may remember about the learner';

describe('a learner the partner has met before', () => {
  let t: TestApp;
  let user: string;
  let asked: LlmRequest[];
  let logged: unknown[][];

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => {
    user = randomUUID();
    t.learners.memoryEnabled = true;
    t.embedder.failing = false;
    logged = [];
    for (const level of ['log', 'warn'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: unknown[]) => void logged.push(args));
    }
    asked = [];
    const llm = t.app.get(LlmProvider);
    const real = llm.streamChat.bind(llm);
    jest.spyOn(llm, 'streamChat').mockImplementation((req, signal) => {
      asked.push(req);
      return real(req, signal);
    });
  });
  afterEach(() => jest.restoreAllMocks());

  const http = () => request(t.app.getHttpServer());
  const start = async (body: CreateSessionRequest = { mode: 'free' }) => {
    const res = await http().post('/sessions').set(USER_ID_HEADER, user).send(body).expect(201);
    return SessionDetail.parse(res.body);
  };
  /** The whole reply; the turn must end with `done` and no `error`. */
  const say = async (sessionId: string, text: string) => {
    const res = await http()
      .post(`/sessions/${sessionId}/turns`)
      .set(USER_ID_HEADER, user)
      .send({ text })
      .expect(200);
    const events = parseSse(res.text);
    expect(events.map((e) => e.event)).not.toContain('error');
    const done = events.find((e) => e.event === 'done')?.data as { message: { content: string } };
    return done.message.content;
  };
  async function firstTalk() {
    const { id: sessionId } = await start();
    for (const fact of FACTS) await say(sessionId, fact);
    await http().post(`/sessions/${sessionId}/end`).set(USER_ID_HEADER, user).expect(200);
    await t.app.get(MemoryWorker).onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId: user,
        sessionId,
        mode: 'free',
        durationSec: 60,
        turnCount: 3,
      }),
    );
    asked = [];
  }

  it('uses the memory that fits and not the others', async () => {
    await firstTalk();
    const { id } = await start();
    const reply = await say(id, 'My cat slept all day.');
    expect(reply).toContain('Has a cat called Miu');
    expect(reply).not.toMatch(/tea|Japan/);
    const system = asked.at(-1)?.systemInstruction ?? '';
    expect(system).toContain(RULES);
    expect(system).toMatch(/- "Has a cat called Miu" \(said on \d{4}-\d{2}-\d{2}\)/);
    const logs = JSON.stringify(logged) + t.logLines.join('\n');
    expect(logs).not.toMatch(/green tea|Miu|Japan/);
    expect(logs).toMatch(/turn timings recallMs=\d+ firstTokenMs=/);
  });

  it('opens each free talk with another memory, the one unused the longest (FR-009)', async () => {
    await firstTalk();
    const openers: (string | undefined)[] = [];
    for (let i = 0; i < FACTS.length; i += 1) openers.push((await start()).messages[0]?.content);
    expect(new Set(openers).size).toBe(3);
    for (const opener of openers) expect(opener).toContain('You told me before');
  });

  it('is told nothing about memory while it is off, and opens as before', async () => {
    await firstTalk();
    t.learners.memoryEnabled = false;
    const session = await start();
    expect(session.messages[0]?.content).toBe(FAKE_OPENER);
    expect(await say(session.id, 'My cat slept all day.')).not.toContain('Miu');
    expect(asked.map((r) => r.systemInstruction).join()).not.toContain(RULES);
  });

  it('opens as before for a learner with no memory, and when the memories cannot be read', async () => {
    expect((await start()).messages[0]?.content).toBe(FAKE_OPENER);
    jest.spyOn(t.app.get(MemoryRepository), 'longestUnused').mockRejectedValue(new Error('down'));
    expect((await start()).messages[0]?.content).toBe(FAKE_OPENER);
  });

  it('never gives a memory to an Image talk opener, which is about its picture', async () => {
    await firstTalk();
    await start({ mode: 'image', theme: 'surprise' });
    expect(asked[0]?.systemInstruction).not.toContain(RULES);
  });

  it('holds the same talks without the text vectors, with no error (SC-006)', async () => {
    t.embedder.failing = true;
    await firstTalk();
    const { id } = await start();
    for (const text of ['My cat slept all day.', 'I drink tea now.', 'I read about Japan.']) {
      expect(await say(id, text)).not.toContain('You told me before');
    }
    expect(asked.at(-1)?.systemInstruction).toContain('nothing comes to mind for this message');
  });
});
