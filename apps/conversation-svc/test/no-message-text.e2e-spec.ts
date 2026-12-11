import { randomUUID } from 'node:crypto';

import { SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { REPEAT_PHRASES } from '../src/speech/repeat-phrases';

import { postAudioTurn } from './support/audio';
import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T080 (feature 003, FR-027) and T097 (feature 004, FR-028): what learners say, what the partner answers and the model key never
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

  it('a spoken turn writes no transcript, no audio, no repeat phrase and no recording key (FR-028)', async () => {
    t.learners.saveRecordings = true;
    const userId = randomUUID();
    const baseUrl = await baseUrlOf(t.app);
    const started = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    const { id: sessionId } = SessionDetail.parse(started.body);

    // Recognised speech, spoken (voice on): the answer carries the reply's audio as base64.
    const spoken = 'my-private-spoken-sentence-about-my-doctor';
    const answer = await (await postAudioTurn(baseUrl, userId, sessionId, `say:${spoken}`)).text();
    const audioBase64 = [...answer.matchAll(/"audioBase64":"([^"]+)"/g)].map((m) => m[1] ?? '');
    expect(audioBase64.length).toBeGreaterThan(0);
    // Silence: the partner asks to repeat (the phrase is part of the answer, not of the logs).
    await (await postAudioTurn(baseUrl, userId, sessionId, 'silence')).text();
    // The recording is kept in the background, then played and replayed through their routes.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const [opener, learner] = t.store.messagesOf(sessionId);
    const key = learner?.audioKey ?? '';
    expect(key).toContain(sessionId); // it was kept: there is a key to look for
    await fetch(`${baseUrl}/sessions/${sessionId}/messages/${learner?.id}/audio`, {
      headers: { [USER_ID_HEADER]: userId },
    }).then((res) => res.arrayBuffer());
    await fetch(`${baseUrl}/sessions/${sessionId}/messages/${opener?.id}/speech`, {
      headers: { [USER_ID_HEADER]: userId },
    }).then((res) => res.text());
    // A failed upload logs a warning too.
    t.recordings.failing = true;
    await (
      await postAudioTurn(baseUrl, userId, sessionId, 'say:another-private-spoken-line')
    ).text();
    await new Promise((resolve) => setTimeout(resolve, 50));
    t.recordings.failing = false;

    const logs = t.logLines.join('\n');
    expect(logs).not.toContain(spoken);
    expect(logs).not.toContain('another-private-spoken-line');
    for (const b64 of audioBase64) expect(logs).not.toContain(b64);
    expect(logs).not.toContain(Buffer.from(`say:${spoken}`).toString('base64'));
    for (const phrase of REPEAT_PHRASES) expect(logs).not.toContain(phrase);
    expect(logs).not.toContain(key);
    expect(logs).not.toContain(`${userId}/${sessionId}`);
    t.learners.saveRecordings = false;
  });
});
