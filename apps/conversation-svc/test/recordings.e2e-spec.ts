import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { RECORDING_TTL_MS } from '../src/sessions/session-view';

import { postAudioTurn } from './support/audio';
import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T085 (feature 004, US7): keeping, playing and deleting the learner's own recordings.

describe('own recordings', () => {
  let t: TestApp;
  let baseUrl: string;
  const userId = randomUUID();
  const otherUser = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    baseUrl = await baseUrlOf(t.app);
  });

  afterAll(async () => {
    await t.close();
  });

  beforeEach(() => {
    t.learners.saveRecordings = true;
    t.recordings.failing = false;
  });

  async function startSession(user = userId): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, user)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  /** A spoken turn; resolves with the stored learner message once its recording is kept (or not). */
  async function speak(sessionId: string, user = userId, wait = true) {
    const res = await postAudioTurn(baseUrl, user, sessionId, 'say:I went to the market', {
      voice: false,
      mime: 'audio/webm;codecs=opus',
    });
    expect(res.status).toBe(200);
    parseSse(await res.text());
    const learner = t.store.messagesOf(sessionId).find((m) => m.author === 'learner');
    if (wait) await sleep(30); // the upload runs in the background
    return t.store.messagesOf(sessionId).find((m) => m.id === learner?.id);
  }

  const getAudio = (sessionId: string, messageId: string, user = userId) =>
    fetch(`${baseUrl}/sessions/${sessionId}/messages/${messageId}/audio`, {
      headers: { [USER_ID_HEADER]: user },
    });

  const detail = async (sessionId: string, user = userId) =>
    SessionDetail.parse(
      (await request(t.app.getHttpServer()).get(`/sessions/${sessionId}`).set(USER_ID_HEADER, user))
        .body,
    );

  it('keeps a spoken message and streams it back with its MIME type, no caching', async () => {
    const sessionId = await startSession();
    const message = await speak(sessionId);
    expect(message?.audioKey).toBe(`${userId}/${sessionId}/${message?.id}`);

    const res = await getAudio(sessionId, message?.id ?? '');
    expect(res.status).toBe(200);
    // The upload parser keeps the media type (any codec parameter is dropped); playback needs only that.
    expect(res.headers.get('content-type')).toBe('audio/webm');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe('say:I went to the market');

    const stored = (await detail(sessionId)).messages.find((m) => m.id === message?.id);
    expect(stored).toMatchObject({ hasRecording: true });
    expect(stored?.audioDurationMs).toBeGreaterThan(0);
  });

  it('keeps nothing when recording storage is off, and the message still works', async () => {
    t.learners.saveRecordings = false;
    const sessionId = await startSession();
    const before = t.recordings.objects.size;
    const message = await speak(sessionId);
    expect(message?.content).toBe('I went to the market');
    expect(message?.audioKey).toBeNull();
    expect(t.recordings.objects.size).toBe(before);
    expect((await getAudio(sessionId, message?.id ?? '')).status).toBe(404);
    expect((await detail(sessionId)).messages.every((m) => !m.hasRecording)).toBe(true);
  });

  it('a failed upload changes nothing for the learner: message, transcript and reply are intact', async () => {
    t.recordings.failing = true;
    const sessionId = await startSession();
    const res = await postAudioTurn(baseUrl, userId, sessionId, 'say:hello again', {
      voice: false,
    });
    const events = parseSse(await res.text()).map((e) => e.event);
    expect(events).toContain('transcript');
    expect(events.at(-1)).toBe('done');
    await sleep(30);
    const learner = t.store.messagesOf(sessionId).find((m) => m.author === 'learner');
    expect(learner?.audioKey).toBeNull();
    expect((await detail(sessionId)).messages.some((m) => m.hasRecording)).toBe(false);
  });

  it('answers 404 for another learner, a typed message, a partner message and an unknown message', async () => {
    const sessionId = await startSession();
    const message = await speak(sessionId);
    expect((await getAudio(sessionId, message?.id ?? '', otherUser)).status).toBe(404);

    const typed = await startSession();
    parseSse(
      await (await postTurn(baseUrl, userId, typed, { text: 'typed', voice: false })).text(),
    );
    const [opener, learner] = t.store.messagesOf(typed);
    expect((await getAudio(typed, learner?.id ?? '')).status).toBe(404);
    expect((await getAudio(typed, opener?.id ?? '')).status).toBe(404);
    expect((await getAudio(typed, randomUUID())).status).toBe(404);
    expect((await getAudio(typed, 'not-a-uuid')).status).toBe(404);
  });

  it('a recording whose object is gone answers 404 and clears the key, so the control goes', async () => {
    const sessionId = await startSession();
    const message = await speak(sessionId);
    t.recordings.objects.delete(message?.audioKey ?? '');
    expect((await getAudio(sessionId, message?.id ?? '')).status).toBe(404);
    const after = t.store.messagesOf(sessionId).find((m) => m.id === message?.id);
    expect(after?.audioKey).toBeNull();
    expect((await detail(sessionId)).messages.some((m) => m.hasRecording)).toBe(false);
  });

  it('after 30 days there is no play control and the recording is refused', async () => {
    const sessionId = await startSession();
    const message = await speak(sessionId);
    const record = t.store.messages.find((m) => m.id === message?.id);
    if (record) record.createdAt = new Date(Date.now() - RECORDING_TTL_MS - 60_000);
    expect((await detail(sessionId)).messages.find((m) => m.id === message?.id)?.hasRecording).toBe(
      false,
    );
    expect((await getAudio(sessionId, message?.id ?? '')).status).toBe(404);
  });

  describe('DELETE /recordings', () => {
    /** The object and key are gone, the play route answers 404, the transcript stays. */
    async function expectDeleted(sessionId: string, messageId: string) {
      expect(t.recordings.objects.has(`${userId}/${sessionId}/${messageId}`)).toBe(false);
      const stored = t.store.messages.find((m) => m.id === messageId);
      expect(stored?.audioKey).toBeNull();
      expect(stored?.content).toBe('I went to the market');
      expect((await getAudio(sessionId, messageId)).status).toBe(404);
    }

    const del = (user: string) =>
      request(t.app.getHttpServer()).delete('/recordings').set(USER_ID_HEADER, user);

    it('removes every recording of the learner and nothing of anybody else, and is idempotent', async () => {
      const mine = [await startSession(), await startSession()];
      const theirs = await startSession(otherUser);
      const mineMessages = [];
      for (const sessionId of mine) mineMessages.push(await speak(sessionId));
      const theirMessage = await speak(theirs, otherUser);
      expect(t.recordings.objects.size).toBeGreaterThanOrEqual(3);

      await del(userId).expect(204);
      for (const [i, sessionId] of mine.entries()) {
        await expectDeleted(sessionId, mineMessages[i]?.id ?? '');
      }
      expect(t.recordings.objects.has(`${otherUser}/${theirs}/${theirMessage?.id}`)).toBe(true);
      expect((await getAudio(theirs, theirMessage?.id ?? '', otherUser)).status).toBe(200);

      await del(userId).expect(204); // nothing left: still fine
    });

    it('needs a signed-in learner (the user header the gateway sets)', async () => {
      await request(t.app.getHttpServer()).delete('/recordings').expect(401);
    });
  });
});
