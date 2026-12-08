import { randomUUID } from 'node:crypto';

import { ErrorResponse, SessionDetail, SessionPage, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T067 (feature 003, US5): the history list and reopening a conversation.

describe('GET /sessions and GET /sessions/:id (history)', () => {
  let t: TestApp;
  let baseUrl: string;

  beforeAll(async () => {
    t = await createTestApp();
    baseUrl = await baseUrlOf(t.app);
  });

  afterAll(async () => {
    await t.close();
  });

  const server = () => t.app.getHttpServer();

  async function startSession(userId: string): Promise<string> {
    const res = await request(server())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  const list = (userId: string, query = '') =>
    request(server()).get(`/sessions${query}`).set(USER_ID_HEADER, userId);

  it('lists only the learner’s sessions, newest first, with the total', async () => {
    const me = randomUUID();
    const other = randomUUID();
    const first = await startSession(me);
    const second = await startSession(me);
    await startSession(other);

    const page = SessionPage.parse((await list(me).expect(200)).body);
    expect(page).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    expect(page.items.map((s) => s.id)).toEqual([second, first]);
    expect(page.items[0]).toMatchObject({ mode: 'free', status: 'open', turnCount: 0 });
  });

  it('pages by 20: page 2 holds the rest, a page past the end is empty', async () => {
    const me = randomUUID();
    const ids: string[] = [];
    for (let i = 0; i < 23; i++) ids.push(await startSession(me));

    const one = SessionPage.parse((await list(me, '?page=1').expect(200)).body);
    const two = SessionPage.parse((await list(me, '?page=2').expect(200)).body);
    const three = SessionPage.parse((await list(me, '?page=3').expect(200)).body);
    expect(one.items).toHaveLength(20);
    expect(two.items).toHaveLength(3);
    expect(three).toMatchObject({ items: [], page: 3, total: 23 });
    expect([...one.items, ...two.items].map((s) => s.id)).toEqual([...ids].reverse());
  });

  it('is empty for a learner with no conversation', async () => {
    const page = SessionPage.parse((await list(randomUUID()).expect(200)).body);
    expect(page).toMatchObject({ items: [], page: 1, total: 0 });
  });

  it('400 VALIDATION_FAILED for page 0, negative, fractional or not a number', async () => {
    for (const bad of ['0', '-1', '1.5', 'abc', '']) {
      const res = await list(randomUUID(), `?page=${bad}`).expect(400);
      expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
    }
  });

  it('shows ended sessions with their duration and turns', async () => {
    const me = randomUUID();
    const id = await startSession(me);
    await (await postTurn(baseUrl, me, id, { text: 'hello' })).text();
    await request(server()).post(`/sessions/${id}/end`).set(USER_ID_HEADER, me).expect(200);

    const page = SessionPage.parse((await list(me).expect(200)).body);
    expect(page.items[0]).toMatchObject({ id, status: 'ended', turnCount: 1 });
    expect(page.items[0]?.durationSec).toBeGreaterThanOrEqual(0);
  });

  it('reopens a conversation with every message by seq, stopped ones included', async () => {
    const me = randomUUID();
    const id = await startSession(me);
    await (await postTurn(baseUrl, me, id, { text: 'first' })).text();
    // A reply cut by a model failure is stored as stopped (US2) and must come back too.
    await (await postTurn(baseUrl, me, id, { text: 'trigger:fail_after_text' })).text();
    await (await postTurn(baseUrl, me, id, { text: 'third' })).text();

    const res = await request(server()).get(`/sessions/${id}`).set(USER_ID_HEADER, me).expect(200);
    const detail = SessionDetail.parse(res.body);
    expect(detail.messages.map((m) => m.seq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(detail.messages.map((m) => `${m.author}:${m.state}`)).toEqual([
      'partner:complete',
      'learner:complete',
      'partner:complete',
      'learner:complete',
      'partner:stopped',
      'learner:complete',
      'partner:complete',
    ]);
  });

  it('404 for another learner’s conversation, same as a missing one', async () => {
    const id = await startSession(randomUUID());
    for (const target of [id, randomUUID()]) {
      const res = await request(server())
        .get(`/sessions/${target}`)
        .set(USER_ID_HEADER, randomUUID())
        .expect(404);
      expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
    }
  });
});
