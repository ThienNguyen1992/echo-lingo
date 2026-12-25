import { randomUUID } from 'node:crypto';

import { TopicPage, USER_ID_HEADER } from '@echo-lingo/contracts';
import type { WeaknessKey } from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_TOPIC_DRAFT } from '../src/llm/fake-structured.llm';
import { StructuredLlm } from '../src/llm/structured-llm';
import { SessionStarter } from '../src/sessions/session-starter.service';
import { SessionsService } from '../src/sessions/sessions.service';
import type { TopicContent } from '../src/topics/topic.repository';
import { TopicsService } from '../src/topics/topics.service';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T018, T019 (feature 014, US2): saving a generated topic and marking a practice session.

const DRAFT = { ...structuredClone(FAKE_TOPIC_DRAFT), level: 'B1' } as unknown as TopicContent;

describe('weakness practice building blocks', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  afterEach(() => jest.restoreAllMocks());

  const http = () => request(t.app.getHttpServer());

  it("saveGenerated keeps the topic as the owner's own, without a review, deletable", async () => {
    const [owner, other] = [randomUUID(), randomUUID()];
    const model = jest.spyOn(t.app.get(StructuredLlm), 'generateObject');
    const topic = await t.app
      .get(TopicsService)
      .saveGenerated(owner, DRAFT, 'Luyện điểm yếu: thì của động từ');
    expect(model).not.toHaveBeenCalled();
    expect(topic).toMatchObject({ kind: 'own', request: 'Luyện điểm yếu: thì của động từ' });

    const mine = await http().get('/topics/mine').set(USER_ID_HEADER, owner).expect(200);
    expect(TopicPage.parse(mine.body).items.map((item) => item.id)).toEqual([topic.id]);
    await http().get(`/topics/${topic.id}`).set(USER_ID_HEADER, other).expect(404);
    await http().delete(`/topics/${topic.id}`).set(USER_ID_HEADER, other).expect(404);
    await http().delete(`/topics/${topic.id}`).set(USER_ID_HEADER, owner).expect(204);
    expect(t.store.topics.has(topic.id)).toBe(false);
  });

  it('POST /sessions never sets a focus and refuses a body that carries one', async () => {
    const userId = randomUUID();
    const res = await http()
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    const { id } = res.body as { id: string };
    expect(t.store.sessions.get(id)?.weaknessFocus).toBeNull();
    await http()
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free', weaknessFocus: ['tense'] })
      .expect(400);
  });

  it('stores 1-2 different closed names and refuses anything else before writing', async () => {
    const userId = randomUUID();
    const starter = t.app.get(SessionStarter);
    const { id } = await starter.create(
      userId,
      { mode: 'free' },
      { weaknessFocus: ['tense', 'pronunciation'] },
    );
    expect(t.store.sessions.get(id)?.weaknessFocus).toEqual(['tense', 'pronunciation']);

    const before = t.store.sessions.size;
    const bad = [[], ['tense', 'tense'], ['tense', 'article', 'pronoun'], ['I go yesterday']];
    for (const weaknessFocus of bad as WeaknessKey[][]) {
      await expect(starter.create(userId, { mode: 'free' }, { weaknessFocus })).rejects.toThrow();
    }
    expect(t.store.sessions.size).toBe(before);
  });

  it('findRecentPractice sees only the own, open, recent practice session', async () => {
    const [userId, other] = [randomUUID(), randomUUID()];
    const sessions = t.app.get(SessionsService);
    const starter = t.app.get(SessionStarter);
    const since = t.clock.now();
    await starter.create(userId, { mode: 'free' });
    await expect(sessions.findRecentPractice(userId, since)).resolves.toBeNull();

    const { id } = await starter.create(userId, { mode: 'free' }, { weaknessFocus: ['tense'] });
    await expect(sessions.findRecentPractice(userId, since)).resolves.toMatchObject({ id });
    await expect(sessions.findRecentPractice(other, since)).resolves.toBeNull();
    const later = new Date(t.clock.now().getTime() + 1);
    await expect(sessions.findRecentPractice(userId, later)).resolves.toBeNull();

    await sessions.end(userId, id);
    await expect(sessions.findRecentPractice(userId, since)).resolves.toBeNull();
  });
});
