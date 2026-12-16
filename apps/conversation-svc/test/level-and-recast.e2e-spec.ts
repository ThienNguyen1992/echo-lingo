import { randomUUID } from 'node:crypto';

import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { LlmProvider } from '../src/llm/llm-provider';
import type { LlmRequest } from '../src/llm/llm-provider';

import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T055 (feature 003, US3): the level is fixed per session (FR-009) and the partner recasts
// instead of correcting (FR-011).

describe('level per session and gentle recasts', () => {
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

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function startSession(): Promise<SessionDetail> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body);
  }

  /** Sends one learner message; returns the final reply text and the model requests made. */
  async function turn(sessionId: string, text: string) {
    const llm = t.app.get(LlmProvider);
    const spy = jest.spyOn(llm, 'streamChat');
    const res = await postTurn(baseUrl, userId, sessionId, { text });
    expect(res.status).toBe(200);
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
    const done = events.find((e) => e.event === 'done');
    if (done?.event !== 'done') throw new Error('no reply');
    const requests = spy.mock.calls.map(([req]) => req as LlmRequest);
    const instruction = requests.at(0)?.systemInstruction ?? '';
    spy.mockRestore();
    return { reply: done.data.message.content, requests, instruction };
  }

  it('keeps the level of the session after the profile changes; a new session uses the new one', async () => {
    t.learners.currentLevel = 'A2';
    const first = await startSession();
    expect(first.cefrLevel).toBe('A2');

    t.learners.currentLevel = 'C1';
    const { requests, instruction } = await turn(first.id, 'I like football');
    expect(requests).toHaveLength(1);
    expect(instruction).toContain('### How to speak at A2');
    expect(instruction).not.toContain('How to speak at C1');
    expect(t.store.sessions.get(first.id)?.cefrLevel).toBe('A2');

    const second = await startSession();
    expect(second.cefrLevel).toBe('C1');
    const next = await turn(second.id, 'I like football');
    expect(next.instruction).toContain('### How to speak at C1');
  });

  it('recasts "Yesterday I go …" with "went" and never names the error', async () => {
    t.learners.currentLevel = 'B1';
    const session = await startSession();
    const { reply, instruction } = await turn(
      session.id,
      'Yesterday I go to the market with my mom',
    );
    expect(reply).toContain('went');
    expect(reply).not.toMatch(/\b(mistake|wrong|incorrect)\b/i);
    expect(instruction).toContain('## When the learner makes a mistake');
  });
  // T036 (feature 012, FR-007, FR-012): whatever the correction mode, the partner's own reply is
  // written from the same instruction: it recasts and never lists errors. Corrections are cards,
  // never part of the reply.
  it.each(['fluency_first', 'balanced', 'accuracy_first'] as const)(
    'keeps the recast style and never lists errors in %s',
    async (mode) => {
      t.learners.currentLevel = 'B1';
      t.learners.correctionMode = mode;
      const session = await startSession();
      const { reply, instruction } = await turn(
        session.id,
        'Yesterday I go to the market with my mom',
      );
      expect(reply).toContain('went');
      expect(reply).not.toMatch(/\b(mistake|wrong|incorrect|error|correction)\b/i);
      expect(instruction).toContain('## When the learner makes a mistake');
      expect(instruction).not.toMatch(/fluency_first|balanced|accuracy_first|correction card/i);
    },
  );

  it('gives the partner the same instruction in every mode', async () => {
    t.learners.currentLevel = 'B1';
    const instructions: string[] = [];
    for (const mode of ['fluency_first', 'balanced', 'accuracy_first'] as const) {
      t.learners.correctionMode = mode;
      const session = await startSession();
      instructions.push((await turn(session.id, 'I like football')).instruction);
    }
    expect(new Set(instructions).size).toBe(1);
  });
});
