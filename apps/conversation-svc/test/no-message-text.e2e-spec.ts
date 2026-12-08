import { randomUUID } from 'node:crypto';

import { SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T080 (feature 003, FR-027): what learners say, what the partner answers and the model key never
// reach the logs, in a full flow (start, turns, a failed turn, a stopped one, end).

const KEY = 'test-key-not-real-0123456789';
const SECRETS = [
  'my-secret-sentence-about-my-dentist',
  'another-private-thing-i-typed',
  'trigger:fail_after_text my-private-text-on-a-failing-turn',
];

describe('logs hold no message text and no model key (FR-027)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ GEMINI_API_KEY: KEY });
  });

  afterAll(async () => {
    await t.close();
  });

  it('writes only ids and counts, whatever happens in a conversation', async () => {
    const userId = randomUUID();
    const baseUrl = await baseUrlOf(t.app);
    const started = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    const detail = SessionDetail.parse(started.body);

    const replies: string[] = [];
    for (const text of SECRETS) {
      replies.push(await (await postTurn(baseUrl, userId, detail.id, { text })).text());
    }
    const long = new AbortController();
    const slow = postTurn(
      baseUrl,
      userId,
      detail.id,
      { text: 'Tell me a long story' },
      long.signal,
    );
    setTimeout(() => long.abort(), 200);
    await slow.then((res) => res.text()).catch(() => undefined);
    await request(t.app.getHttpServer())
      .post(`/sessions/${detail.id}/end`)
      .set(USER_ID_HEADER, userId)
      .expect(200);

    expect(t.logLines.length).toBeGreaterThan(0);
    const logs = t.logLines.join('\n');
    // What the learner typed and what the partner said (taken from the answers themselves).
    for (const secret of SECRETS) expect(logs).not.toContain(secret);
    expect(logs).not.toContain('Tell me a long story');
    for (const message of detail.messages) expect(logs).not.toContain(message.content);
    const stored = await request(t.app.getHttpServer())
      .get(`/sessions/${detail.id}`)
      .set(USER_ID_HEADER, userId)
      .expect(200);
    for (const message of SessionDetail.parse(stored.body).messages) {
      expect(logs).not.toContain(message.content);
    }
    expect(logs).not.toContain(KEY);
  });
});
