import { randomUUID } from 'node:crypto';

import {
  createEnvelope,
  ErrorResponse,
  MemoryList,
  ROUTING_KEYS,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import { MemoryWorker } from '../src/memory/memory.worker';
import { ReportWorker } from '../src/reports/report.worker';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T022 (feature 016): GET /memories and DELETE /memories/:id (FR-013, FR-014, FR-016).

describe('/memories', () => {
  let t: TestApp;
  const alice = randomUUID();
  const bob = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterAll(async () => {
    await t.close();
    jest.restoreAllMocks();
  });
  beforeEach(() => {
    const memory = (userId: string, text: string, minute: number) => ({
      id: randomUUID(),
      userId,
      kind: 'interest' as const,
      text,
      sessionId: randomUUID(),
      lastSeenAt: new Date(Date.UTC(2026, 11, 23, 10, minute)),
      source: `I said: ${text}`,
      embedding: null,
    });
    t.store.memories = [
      memory(alice, 'Likes tea', 1),
      memory(alice, 'Has a cat', 2),
      memory(bob, 'Likes jazz', 3),
    ];
  });

  const list = async (owner: string) => {
    const res = await request(t.app.getHttpServer())
      .get('/memories')
      .set({ [USER_ID_HEADER]: owner })
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    return MemoryList.parse(res.body).memories;
  };
  const remove = (owner: string, id: string) =>
    request(t.app.getHttpServer())
      .delete(`/memories/${id}`)
      .set({ [USER_ID_HEADER]: owner });

  it("lists only the learner's own memories, newest first, also while memory is off", async () => {
    await expect(list(alice)).resolves.toMatchObject([
      { text: 'Has a cat', source: 'I said: Has a cat', lastSeenAt: '2026-12-23T10:02:00.000Z' },
      { text: 'Likes tea' },
    ]);
    await expect(list(randomUUID())).resolves.toEqual([]);
  });

  it('deletes one memory; asking again answers 404', async () => {
    const id = t.store.memories[0]?.id ?? '';
    await remove(alice, id).expect(204);
    await expect(list(alice)).resolves.toMatchObject([{ text: 'Has a cat' }]);
    await remove(alice, id).expect(404);
  });

  it("answers the same 404 for an unknown, a malformed and another learner's id", async () => {
    const theirs = t.store.memories[2]?.id ?? '';
    const answers = await Promise.all(
      [randomUUID(), 'not-an-id', theirs].map((id) => remove(alice, id).expect(404)),
    );
    const errors = answers.map((res) => ErrorResponse.parse(res.body));
    expect(new Set(errors.map(({ code, message }) => `${code} ${message}`)).size).toBe(1);
    expect(errors[0]?.code).toBe('NOT_FOUND');
    await expect(list(bob)).resolves.toHaveLength(1);
  });

  it('refuses a request without a learner', async () => {
    await request(t.app.getHttpServer()).get('/memories').expect(401);
  });

  it('remembers a finished talk in the running service, and the report is made as before', async () => {
    t.learners.memoryEnabled = true;
    const carol = randomUUID();
    const as = { [USER_ID_HEADER]: carol };
    const http = request(t.app.getHttpServer());
    const { body } = await http.post('/sessions').set(as).send({ mode: 'free' }).expect(201);
    const sessionId = (body as { id: string }).id;
    for (const content of ['I love cooking.', 'It is fun.', 'Goodbye.']) {
      await http.post(`/sessions/${sessionId}/turns`).set(as).send({ text: content }).expect(200);
    }
    await http.post(`/sessions/${sessionId}/end`).set(as).expect(200);
    const ended = createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
      userId: carol,
      sessionId,
      mode: 'free',
      durationSec: 60,
      turnCount: 3,
    });
    await Promise.all([
      t.app.get(MemoryWorker).onSessionEnded(ended),
      t.app.get(ReportWorker).onSessionEnded(ended),
    ]);
    await expect(list(carol)).resolves.toMatchObject([
      { text: 'Likes cooking', kind: 'interest', source: 'I love cooking.', sessionId },
    ]);
    expect(t.store.reports.get(sessionId)?.status).toBe('ready');
    expect(t.logLines.join('\n')).not.toMatch(/cooking/i);
  });
});
