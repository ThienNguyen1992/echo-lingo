import { randomUUID } from 'node:crypto';

import {
  ErrorResponse,
  PracticePreview,
  SessionDetail,
  USER_ID_HEADER,
  WeaknessProfile,
} from '@echo-lingo/contracts';
import type { MistakeCategory } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import { FAKE_STRUCTURED_TRIGGERS } from '../src/llm/fake-structured.llm';
import type { FakeHistoryEntry } from '../src/weaknesses/fake-weakness-history.repository';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T008 (feature 014): GET /weaknesses over HTTP: shape, empty state, owner only (FR-024, SC-007).

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

function sessions(userId: string, count: number, category: MistakeCategory): FakeHistoryEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    userId,
    sessionId: randomUUID(),
    status: 'ended' as const,
    reportStatus: 'ready' as const,
    startedAt: daysAgo(i + 1),
    corrections: [
      {
        original: `I go yesterday (${i})`,
        corrected: `I went yesterday (${i})`,
        explanationVi: 'Dùng quá khứ đơn.',
        type: 'grammar' as const,
        category,
      },
    ],
  }));
}

describe('GET /weaknesses', () => {
  let t: TestApp;
  const alice = randomUUID();
  const bob = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const get = (owner?: string) => {
    const req = request(t.app.getHttpServer()).get('/weaknesses');
    return owner ? req.set({ [USER_ID_HEADER]: owner }) : req;
  };

  it('returns the list with the contract shape and no-store', async () => {
    t.weaknessHistory.replace(sessions(alice, 4, 'tense'));
    const res = await get(alice).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = WeaknessProfile.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.weaknesses[0]).toMatchObject({
      key: 'cat:tense',
      nameVi: 'Thì của động từ',
      sessionCount: 4,
      historySize: 4,
    });
    expect(body.weaknesses[0]?.examples[0]?.said).toMatch(/^I go yesterday/);
  });

  it('answers the empty state for two finished sessions', async () => {
    t.weaknessHistory.replace(sessions(alice, 2, 'tense'));
    const body = WeaknessProfile.parse((await get(alice).expect(200)).body);
    expect(body).toMatchObject({ status: 'not_enough', needed: 1, weaknesses: [] });
  });

  it('shows each learner only their own weaknesses', async () => {
    t.weaknessHistory.replace([...sessions(alice, 4, 'tense'), ...sessions(bob, 4, 'article')]);
    const a = WeaknessProfile.parse((await get(alice).expect(200)).body);
    const b = WeaknessProfile.parse((await get(bob).expect(200)).body);
    expect(a.weaknesses.map((w) => w.key)).toEqual(['cat:tense']);
    expect(b.weaknesses.map((w) => w.key)).toEqual(['cat:article']);
  });

  it('refuses a request without a learner', async () => {
    await get().expect(401);
  });

  it('writes counts only to the log, never a learner sentence (FR-028)', async () => {
    const spy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      t.weaknessHistory.replace(sessions(alice, 4, 'tense'));
      await get(alice).expect(200);
      const lines = spy.mock.calls.map((call) => JSON.stringify(call));
      expect(lines.join('\n')).toContain('weaknesses=1');
      expect(lines.join('\n')).not.toContain('I go yesterday');
    } finally {
      spy.mockRestore();
    }
  });
});

// T022 (feature 014, US2): the preview and the start over HTTP (contracts/rest-and-errors.md).
describe('practice preview and start', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ TOPIC_GENERATIONS_PER_DAY: '1' });
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(() => {
    t.reviewWords.available = ['reserve'];
    t.reviewWords.reads = [];
  });

  const http = () => request(t.app.getHttpServer());
  const preview = (owner: string) =>
    http().get('/weaknesses/practice/preview').set(USER_ID_HEADER, owner);
  const start = (owner: string, body: object = {}) =>
    http().post('/weaknesses/practice').set(USER_ID_HEADER, owner).send(body);

  it('previews with the contract shape and no-store, and creates nothing', async () => {
    const learner = randomUUID();
    t.weaknessHistory.replace(sessions(learner, 3, 'tense'));
    const res = await preview(learner).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(PracticePreview.parse(res.body)).toMatchObject({
      canStart: true,
      focus: [{ key: 'tense', nameVi: 'Thì của động từ' }],
      reviewWords: ['reserve'],
    });
    expect(t.store.sessions.size).toBe(0);
    expect([...t.store.topics.values()].filter((row) => row.kind === 'own')).toHaveLength(0);
    expect(t.store.topicGenerations).toHaveLength(0);

    const empty = await preview(randomUUID()).expect(200);
    expect(PracticePreview.parse(empty.body)).toMatchObject({ canStart: false, focus: [] });
  });

  it('starts with 201, repeats with 200, and keeps the practice to its owner (FR-024)', async () => {
    const [learner, other] = [randomUUID(), randomUUID()];
    t.weaknessHistory.replace(sessions(learner, 3, 'tense'));
    const res = await start(learner, { lengthMin: 10 }).expect(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const session = SessionDetail.parse(res.body);
    expect(session).toMatchObject({ mode: 'custom', status: 'open' });

    const repeat = await start(learner).expect(200);
    expect(SessionDetail.parse(repeat.body).id).toBe(session.id);

    const topicId = t.store.sessions.get(session.id)?.topicId;
    await http().get(`/topics/${topicId}`).set(USER_ID_HEADER, learner).expect(200);
    await http().get(`/topics/${topicId}`).set(USER_ID_HEADER, other).expect(404);
    await http().get(`/sessions/${session.id}`).set(USER_ID_HEADER, other).expect(404);
    await start(other).expect(409);
  });

  it('answers the error codes of the contract', async () => {
    const codeOf = async (call: request.Test, status: number) =>
      ErrorResponse.parse((await call.expect(status)).body).code;
    const learner = randomUUID();
    t.weaknessHistory.replace([]);
    expect(await codeOf(start(learner), 409)).toBe('NO_WEAKNESS');

    const refused = sessions(learner, 3, 'tense').map((entry) => ({
      ...entry,
      corrections: (entry.corrections ?? []).map((correction) => ({
        ...correction,
        original: `${FAKE_STRUCTURED_TRIGGERS.REJECT}hate`,
      })),
    }));
    t.weaknessHistory.replace(refused);
    expect(await codeOf(start(learner), 422)).toBe('TOPIC_REJECTED');
    // The refusal used the only generation of the day.
    expect(await codeOf(start(learner), 429)).toBe('TOPIC_LIMIT_REACHED');
    expect([...t.store.sessions.values()].some((row) => row.userId === learner)).toBe(false);
  });

  it('refuses an unknown field, a wrong length and a request without a learner', async () => {
    const learner = randomUUID();
    t.weaknessHistory.replace(sessions(learner, 3, 'tense'));
    await start(learner, { weaknessFocus: ['article'] }).expect(400);
    await start(learner, { lengthMin: 7 }).expect(400);
    await http().post('/weaknesses/practice').send({}).expect(401);
    await http().get('/weaknesses/practice/preview').expect(401);
    expect(t.reviewWords.reads).toEqual([]);
  });
});
