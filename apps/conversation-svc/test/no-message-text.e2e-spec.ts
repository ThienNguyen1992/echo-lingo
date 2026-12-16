import { randomUUID } from 'node:crypto';

import {
  MistakeList,
  SessionDetail,
  Topic,
  TopicDraft,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { REPEAT_PHRASES } from '../src/speech/repeat-phrases';

import { postAudioTurn } from './support/audio';
import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';
import { TEST_ENV } from './support/test-env';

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

  // T041 (feature 012, FR-028): the analysis and the mistake routes keep message, corrected and
  // explanation text out of the logs, whatever the mode.
  it('the analysis and the mistake routes log no message, correction or explanation text', async () => {
    const userId = randomUUID();
    const baseUrl = await baseUrlOf(t.app);
    const started = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    const { id } = SessionDetail.parse(started.body);
    const sentences = [
      'Yesterday I go to the supermarket.',
      'trigger:generation_fail Yesterday I go to the supermarket.',
      'trigger:invalid_shape She dont like coffee.',
    ];
    for (const mode of ['fluency_first', 'balanced'] as const) {
      t.learners.correctionMode = mode;
      for (const text of sentences) await (await postTurn(baseUrl, userId, id, { text })).text();
    }
    const listed = await request(t.app.getHttpServer())
      .get(`/sessions/${id}/mistakes`)
      .set(USER_ID_HEADER, userId)
      .expect(200);
    const mistakes = MistakeList.parse(listed.body).mistakes;
    expect(mistakes.length).toBeGreaterThan(0);
    const first = mistakes[0];
    await request(t.app.getHttpServer())
      .post(`/sessions/${id}/mistakes/${first?.id}/dismiss`)
      .set(USER_ID_HEADER, userId)
      .expect(204);
    await request(t.app.getHttpServer())
      .post(`/sessions/${id}/mistakes/${randomUUID()}/dismiss`)
      .set(USER_ID_HEADER, userId)
      .expect(404);

    const logs = t.logLines.join('\n');
    for (const mistake of mistakes) {
      for (const text of [
        mistake.said,
        mistake.corrected,
        mistake.natural,
        mistake.explanationVi,
      ]) {
        expect(logs).not.toContain(text);
      }
    }
    expect(logs).not.toContain('supermarket');
    expect(logs).not.toContain('grocery');
    expect(logs).not.toContain('quá khứ đơn');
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

  it('writes no typed topic request, draft fields, scenario, target words, or draft secret to logs (T069, FR-027)', async () => {
    const userId = randomUUID();
    const baseUrl = await baseUrlOf(t.app);
    const typedRequest = 'secret-topic-request-about-vintage-guitar-repair';
    const turnWithWord = 'Hello, can we check secretfret and secretbridge on my guitar today?';

    const draftRes = await request(t.app.getHttpServer())
      .post('/topics/drafts')
      .set(USER_ID_HEADER, userId)
      .send({ request: typedRequest, level: 'B1' })
      .expect(200);
    const draft = TopicDraft.parse(draftRes.body);

    const createPayload = {
      title: 'Secret Vintage Guitar Repair',
      summaryVi: 'Bí mật sửa đàn guitar cổ',
      category: draft.category,
      level: draft.level,
      request: typedRequest,
      scenario: {
        partnerRole: 'secret-luthier-partner',
        learnerRole: 'secret-musician-learner',
        setting: 'At secret-guitar-workshop by the river',
        goals: ['secret-goal-explain-crack', 'secret-goal-ask-repair-time'],
      },
      targetWords: [
        { text: 'secretfret', forms: [] },
        { text: 'secretstrings', forms: [] },
        { text: 'secrettuning', forms: [] },
        { text: 'secretbridge', forms: ['secretbridges'] },
        { text: 'secretneck', forms: [] },
        { text: 'secretpick', forms: [] },
      ],
    };
    const createdRes = await request(t.app.getHttpServer())
      .post('/topics')
      .set(USER_ID_HEADER, userId)
      .send(createPayload)
      .expect(201);
    const created = Topic.parse(createdRes.body);

    const patchPayload = {
      ...createPayload,
      title: 'Updated Secret Guitar Workshop',
      summaryVi: 'Bí mật cập nhật tiệm đàn',
      scenario: {
        ...createPayload.scenario,
        partnerRole: 'updated-secret-luthier-role',
        goals: ['updated-secret-goal-acoustic', 'secret-goal-ask-repair-time'],
      },
    };
    await request(t.app.getHttpServer())
      .patch(`/topics/${created.id}`)
      .set(USER_ID_HEADER, userId)
      .send(patchPayload)
      .expect(200);

    await request(t.app.getHttpServer())
      .get('/topics/mine')
      .set(USER_ID_HEADER, userId)
      .expect(200);

    const sessionRes = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'custom', topicId: created.id })
      .expect(201);
    const session = SessionDetail.parse(sessionRes.body);

    const replySse = await (
      await postTurn(baseUrl, userId, session.id, { text: turnWithWord })
    ).text();
    expect(replySse).toContain('event: vocab');

    await request(t.app.getHttpServer())
      .delete(`/topics/${created.id}`)
      .set(USER_ID_HEADER, userId)
      .expect(204);

    const logs = t.logLines.join('\n');
    const forbidden = [
      typedRequest,
      TEST_ENV.TOPIC_DRAFT_SECRET,
      createPayload.title,
      createPayload.summaryVi,
      createPayload.scenario.partnerRole,
      createPayload.scenario.learnerRole,
      createPayload.scenario.setting,
      ...createPayload.scenario.goals,
      ...createPayload.targetWords.map((w) => w.text),
      patchPayload.title,
      patchPayload.summaryVi,
      patchPayload.scenario.partnerRole,
      ...patchPayload.scenario.goals,
      turnWithWord,
      ...session.messages.map((m) => m.content),
    ];
    for (const secret of forbidden) expect(logs).not.toContain(secret);
  });
});
