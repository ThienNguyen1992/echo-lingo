import { randomUUID } from 'node:crypto';

import { ReplaySentence, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T072 (feature 004, US5): "listen again" speaks a stored partner reply in the voice and speed the
// learner has now, and changes nothing in the conversation.

describe('listen again (replay of a stored reply)', () => {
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
    t.learners.preferredVoice = 'af_heart';
    t.learners.speechRate = 'normal';
    t.speech.synthesized.length = 0;
  });

  async function startSession(): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function replay(sessionId: string, messageId: string) {
    const res = await fetch(`${baseUrl}/sessions/${sessionId}/messages/${messageId}/speech`, {
      headers: { [USER_ID_HEADER]: userId },
    });
    expect(res.status).toBe(200);
    return (await res.text())
      .split('\n')
      .filter(Boolean)
      .map((line) => ReplaySentence.parse(JSON.parse(line)));
  }

  const partnerMessages = (sessionId: string) =>
    t.store.messagesOf(sessionId).filter((m) => m.author === 'partner');

  it('uses the voice and speed the learner has at each call', async () => {
    const sessionId = await startSession();
    const [opener] = partnerMessages(sessionId);

    await replay(sessionId, opener?.id ?? '');
    expect(t.speech.synthesized.at(-1)).toMatchObject({ voice: 'af_heart', speed: 'normal' });

    // The learner changes voice and speed in the profile between the two calls.
    t.learners.preferredVoice = 'am_michael';
    t.learners.speechRate = 'slow';
    t.speech.synthesized.length = 0;
    const second = await replay(sessionId, opener?.id ?? '');
    expect(second.length).toBeGreaterThan(0);
    expect(t.speech.synthesized.length).toBe(second.length);
    expect(t.speech.synthesized.every((r) => r.voice === 'am_michael' && r.speed === 'slow')).toBe(
      true,
    );
  });

  it('speaks any partner reply, not only the opener, and adds no message or turn', async () => {
    const sessionId = await startSession();
    const res = await postTurn(baseUrl, userId, sessionId, { text: 'hello there', voice: false });
    expect(parseSse(await res.text()).at(-1)?.event).toBe('done');
    const reply = partnerMessages(sessionId).at(-1);
    expect(reply?.seq).toBeGreaterThan(1);

    const before = {
      messages: t.store.messagesOf(sessionId).length,
      turns: t.store.sessions.get(sessionId)?.turnCount,
    };
    t.learners.preferredVoice = 'am_michael';
    await replay(sessionId, reply?.id ?? '');
    await replay(sessionId, reply?.id ?? '');
    expect(t.speech.synthesized.some((r) => r.voice === 'am_michael')).toBe(true);
    expect(t.store.messagesOf(sessionId).length).toBe(before.messages);
    expect(t.store.sessions.get(sessionId)?.turnCount).toBe(before.turns);
    expect(before.turns).toBe(1);
  });
});
