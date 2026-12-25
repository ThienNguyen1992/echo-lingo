import { randomUUID } from 'node:crypto';

import type { MistakeCategory, SessionLengthMin } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import { FAKE_STRUCTURED_TRIGGERS } from '../src/llm/fake-structured.llm';
import { StructuredLlm } from '../src/llm/structured-llm';
import { SessionRepository } from '../src/persistence/session.repository';
import type { FakeHistoryEntry } from '../src/weaknesses/fake-weakness-history.repository';
import { WeaknessPracticeService } from '../src/weaknesses/weakness-practice.service';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T021 (feature 014, US2): starting a practice session makes one topic and one conversation, or
// nothing at all (FR-014, FR-019, FR-020). Real services over the in-memory store and fake model.

const LIMIT = 3;

describe('WeaknessPracticeService.start', () => {
  let t: TestApp;
  let service: WeaknessPracticeService;
  let userId: string;

  beforeAll(async () => {
    t = await createTestApp({ TOPIC_GENERATIONS_PER_DAY: String(LIMIT) });
    service = t.app.get(WeaknessPracticeService);
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(() => {
    userId = randomUUID();
    t.reviewWords.available = [];
    t.learners.currentLevel = 'B1';
  });
  afterEach(() => jest.restoreAllMocks());

  /** Three finished sessions that each hold one correction of every category. */
  function seed(said = 'I go to the park yesterday.', categories: MistakeCategory[] = ['tense']) {
    const now = t.clock.now().getTime();
    t.weaknessHistory.replace(
      [1, 2, 3].map((hour): FakeHistoryEntry => ({
        userId,
        sessionId: randomUUID(),
        status: 'ended',
        reportStatus: 'ready',
        startedAt: new Date(now - hour * 3_600_000),
        corrections: categories.map((category) => ({
          original: said,
          corrected: 'I went to the park yesterday.',
          explanationVi: 'Dùng quá khứ đơn.',
          type: 'grammar',
          category,
        })),
      })),
    );
  }

  const topics = () => [...t.store.topics.values()].filter((row) => row.ownerId === userId);
  const sessions = () => [...t.store.sessions.values()].filter((row) => row.userId === userId);
  const generations = () => t.store.topicGenerations.filter((row) => row.userId === userId);

  it('makes one own topic and one custom conversation marked with its focus', async () => {
    seed(undefined, ['tense', 'article']);
    t.reviewWords.available = ['reserve'];
    const { session, created } = await service.start(userId, { lengthMin: 5 as SessionLengthMin });
    expect(created).toBe(true);
    expect(session).toMatchObject({ mode: 'custom', status: 'open', cefrLevel: 'B1' });
    expect(session.messages).toHaveLength(1);

    const [topic] = topics();
    expect(topics()).toHaveLength(1);
    expect(topic).toMatchObject({
      kind: 'own',
      level: 'B1',
      request: 'Luyện điểm yếu: mạo từ (a, an, the), thì của động từ',
    });
    expect(topic?.targetWords.map((word) => word.text)).toContain('reserve');
    expect(sessions()).toHaveLength(1);
    expect(sessions()[0]).toMatchObject({
      topicId: topic?.id,
      weaknessFocus: ['article', 'tense'],
      plan: { lengthMin: 5 },
    });
    expect(generations()).toHaveLength(1);
  });

  it('gives a C2 learner a C1 topic and keeps their own level on the conversation', async () => {
    seed();
    t.learners.currentLevel = 'C2';
    const { session } = await service.start(userId, {});
    expect(topics()[0]?.level).toBe('C1');
    expect(session.cefrLevel).toBe('C2');
  });

  it('answers a double tap with one topic and one conversation (FR-019)', async () => {
    seed();
    const [first, second] = await Promise.all([
      service.start(userId, {}),
      service.start(userId, {}),
    ]);
    expect([first.created, second.created]).toEqual([true, false]);
    expect(second.session.id).toBe(first.session.id);
    expect([topics().length, sessions().length, generations().length]).toEqual([1, 1, 1]);
  });

  it('gives the same conversation back inside a minute and makes a new one after it', async () => {
    seed();
    const first = await service.start(userId, {});
    t.clock.advance(50);
    const repeat = await service.start(userId, {});
    expect(repeat).toMatchObject({ created: false, session: { id: first.session.id } });
    expect(generations()).toHaveLength(1);

    t.clock.advance(15);
    const next = await service.start(userId, {});
    expect(next.created).toBe(true);
    expect(next.session.id).not.toBe(first.session.id);
    expect([topics().length, sessions().length, generations().length]).toEqual([2, 2, 2]);
  });

  it('answers 409 NO_WEAKNESS without using the daily limit', async () => {
    t.weaknessHistory.replace([]);
    await expect(service.start(userId, {})).rejects.toMatchObject({
      status: 409,
      code: 'NO_WEAKNESS',
    });
    expect([topics().length, sessions().length, generations().length]).toEqual([0, 0, 0]);
  });

  it('at the daily limit answers 429, makes nothing and keeps the list (FR-020)', async () => {
    seed();
    const now = new Date();
    for (let i = 0; i < LIMIT; i++) {
      t.store.topicGenerations.push({ id: randomUUID(), userId, createdAt: now });
    }
    const model = jest.spyOn(t.app.get(StructuredLlm), 'generateObject');
    await expect(service.start(userId, {})).rejects.toMatchObject({
      status: 429,
      code: 'TOPIC_LIMIT_REACHED',
    });
    expect(model).not.toHaveBeenCalled();
    expect([topics().length, sessions().length]).toEqual([0, 0]);
    expect((await service.list(userId)).weaknesses).toHaveLength(1);
  });

  it.each([
    ['a refusal', `${FAKE_STRUCTURED_TRIGGERS.REJECT}hate`, 422, 'TOPIC_REJECTED'],
    ['a model failure', FAKE_STRUCTURED_TRIGGERS.FAIL, 503, 'LLM_UNAVAILABLE'],
  ])(
    'leaves nothing after %s, and the learner can try again',
    async (_name, said, status, code) => {
      seed(said);
      await expect(service.start(userId, {})).rejects.toMatchObject({ status, code });
      expect([topics().length, sessions().length]).toEqual([0, 0]);
      expect((await service.list(userId)).weaknesses).toHaveLength(1);

      seed();
      expect((await service.start(userId, {})).created).toBe(true);
    },
  );

  it('removes the topic when the conversation cannot be created', async () => {
    seed();
    jest
      .spyOn(t.app.get(SessionRepository), 'create')
      .mockRejectedValueOnce(new Error('database down'));
    await expect(service.start(userId, {})).rejects.toThrow('database down');
    expect([topics().length, sessions().length]).toEqual([0, 0]);
  });

  it('does not use the daily limit when the learner profile cannot be read', async () => {
    seed();
    jest.spyOn(t.learners, 'level').mockRejectedValueOnce(new Error('user-svc down'));
    await expect(service.start(userId, {})).rejects.toThrow('user-svc down');
    expect(generations()).toHaveLength(0);
  });

  it('logs one line with counts and keys only (FR-028)', async () => {
    seed();
    t.reviewWords.available = ['reserve'];
    const spy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await service.start(userId, {});
    expect(spy.mock.calls).toEqual([['practice start reused=false focus=tense words=1']]);
  });
});
