import { randomUUID } from 'node:crypto';

import {
  ErrorResponse,
  parseEvent,
  SessionDetail,
  SessionSummary,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import { OutboxRelay } from '@echo-lingo/nest-common/messaging';
import request from 'supertest';

import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T059 (feature 003, US4): ending a conversation once, with one `session.ended` in the outbox.

describe('POST /sessions/:id/end', () => {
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

  const server = () => t.app.getHttpServer();

  async function startSession(): Promise<string> {
    const res = await request(server())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  const end = (id: string, user = userId) =>
    request(server())
      .post(`/sessions/${id}/end`)
      .set(USER_ID_HEADER, user)
      .set('x-request-id', 'end-request-0001');

  const outboxOf = (sessionId: string) =>
    t.store.outbox.filter(
      (row) => (row.envelope as { payload: { sessionId: string } }).payload.sessionId === sessionId,
    );

  it('ends the session: status, end time, duration, turn count and one outbox event', async () => {
    const id = await startSession();
    const turn = await postTurn(baseUrl, userId, id, { text: 'I like football' });
    await turn.text();

    const res = await end(id).expect(200);
    const summary = SessionSummary.parse(res.body);
    expect(summary).toMatchObject({ id, status: 'ended', turnCount: 1 });
    expect(summary.endedAt).not.toBeNull();
    expect(summary.durationSec).toBeGreaterThanOrEqual(0);
    expect(t.store.sessions.get(id)).toMatchObject({ status: 'ended', turnCount: 1 });

    const rows = outboxOf(id);
    expect(rows).toHaveLength(1);
    const event = parseEvent(rows[0]?.envelope);
    expect(event).toMatchObject({
      type: 'session.ended',
      version: 1,
      requestId: 'end-request-0001',
      payload: {
        userId,
        sessionId: id,
        mode: 'free',
        durationSec: summary.durationSec,
        turnCount: 1,
      },
    });
    expect(event.eventId).toBe(rows[0]?.eventId);
  });

  it('is idempotent: a second call returns the same values and writes no event', async () => {
    const id = await startSession();
    const first = SessionSummary.parse((await end(id).expect(200)).body);
    const second = SessionSummary.parse((await end(id).expect(200)).body);
    expect(second).toEqual(first);
    expect(outboxOf(id)).toHaveLength(1);
  });

  it('refuses a turn after the end with 409 SESSION_ENDED', async () => {
    const id = await startSession();
    await end(id).expect(200);
    const res = await postTurn(baseUrl, userId, id, { text: 'Are you still there?' });
    expect(res.status).toBe(409);
    expect(ErrorResponse.parse(await res.json()).code).toBe('SESSION_ENDED');
  });

  it('404 for a session of another learner, a missing one or a malformed id', async () => {
    const id = await startSession();
    for (const [sessionId, user] of [
      [id, randomUUID()],
      [randomUUID(), userId],
      ['not-a-uuid', userId],
    ] as const) {
      const res = await end(sessionId, user).expect(404);
      expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
    }
    expect(t.store.sessions.get(id)?.status).toBe('open');
    expect(outboxOf(id)).toHaveLength(0);
  });

  it('the relay publishes the event and marks it published', async () => {
    const id = await startSession();
    await end(id).expect(200);
    await t.app.get(OutboxRelay).kick();
    const [row] = outboxOf(id);
    expect(row?.publishedAt).toBeInstanceOf(Date);
    expect(t.events.published).toContainEqual(row?.envelope);
  });
});
