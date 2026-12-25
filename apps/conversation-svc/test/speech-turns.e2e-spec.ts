import { randomUUID } from 'node:crypto';

import {
  ReplaySentence,
  SessionDetail,
  TurnStreamEvent,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_TRIGGERS } from '../src/llm/fake-llm.provider';
import { TTS_FAIL_MARKER } from '../src/speech/fake-speech.client';

import { postAudioTurn } from './support/audio';
import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T041 (feature 004, US2): the reply is spoken sentence by sentence; any partner reply can be replayed.

describe('spoken replies', () => {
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

  beforeEach(() => {
    t.speech.failSynthesis = false;
    t.speech.synthesisDelayMs = () => 0;
    t.speech.synthesized.length = 0;
  });

  async function startSession(user = userId): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, user)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function turn(sessionId: string, body: Record<string, unknown>) {
    const res = await postTurn(baseUrl, userId, sessionId, body);
    expect(res.status).toBe(200);
    return parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
  }

  const names = (events: { event: string }[]) => events.map((e) => e.event);

  describe('typed turn with voice', () => {
    it('streams sentence then audio in order, and done after the last audio', async () => {
      const sessionId = await startSession();
      const events = await turn(sessionId, { text: 'I like football', voice: true });
      const kinds = names(events);

      const sentences = events.flatMap((e) => (e.event === 'sentence' ? [e.data] : []));
      const audios = events.flatMap((e) => (e.event === 'audio' ? [e.data] : []));
      expect(sentences.length).toBeGreaterThan(0);
      expect(sentences.map((s) => s.index)).toEqual(sentences.map((_, i) => i));
      expect(audios.map((a) => a.index)).toEqual(sentences.map((_, i) => i));
      expect(audios.every((a) => a.audioBase64 !== null && a.mime === 'audio/ogg')).toBe(true);
      expect(kinds.at(-1)).toBe('done');
      expect(kinds.lastIndexOf('audio')).toBe(kinds.length - 3);
      expect(kinds.at(-2)).toBe('mc');
      // a sentence is announced before its own audio
      sentences.forEach((_, i) => {
        const at = events.findIndex((e) => e.event === 'sentence' && e.data.index === i);
        const audioAt = events.findIndex((e) => e.event === 'audio' && e.data.index === i);
        expect(at).toBeLessThan(audioAt);
      });
      // the sentences are the stored reply
      const stored = t.store.messagesOf(sessionId).filter((m) => m.author === 'partner')[1];
      expect(sentences.map((s) => s.text).join(' ')).toBe(stored?.content);
    });

    it('speaks with the learner voice and speed', async () => {
      t.learners.preferredVoice = 'am_michael';
      t.learners.speechRate = 'slow';
      try {
        await turn(await startSession(), { text: 'hello', voice: true });
        expect(t.speech.synthesized.length).toBeGreaterThan(0);
        expect(
          t.speech.synthesized.every((r) => r.voice === 'am_michael' && r.speed === 'slow'),
        ).toBe(true);
      } finally {
        t.learners.preferredVoice = 'af_heart';
        t.learners.speechRate = 'normal';
      }
    });

    it('speaks by default when voice is not given', async () => {
      const events = await turn(await startSession(), { text: 'hello' });
      expect(names(events)).toContain('audio');
    });

    it('sends text only and calls no speech with voice: false', async () => {
      const events = await turn(await startSession(), { text: 'hello', voice: false });
      expect(names(events)).not.toContain('sentence');
      expect(names(events)).not.toContain('audio');
      expect(names(events).at(-1)).toBe('done');
      expect(t.speech.synthesized).toEqual([]);
    });

    it('marks a sentence with no audio when speech fails, and the reply completes', async () => {
      t.speech.failSynthesis = true;
      const sessionId = await startSession();
      const events = await turn(sessionId, { text: 'hello', voice: true });
      const audios = events.flatMap((e) => (e.event === 'audio' ? [e.data] : []));
      expect(audios.length).toBeGreaterThan(0);
      expect(audios.every((a) => a.audioBase64 === null)).toBe(true);
      expect(names(events).at(-1)).toBe('done');
      expect(t.store.messagesOf(sessionId).at(-1)).toMatchObject({ state: 'complete' });
    });

    it('delivers audio in order when a later sentence is made faster', async () => {
      t.speech.synthesisDelayMs = (text) => (text.length > 40 ? 40 : 0);
      const events = await turn(await startSession(), { text: 'hello', voice: true });
      const order = events.flatMap((e) => (e.event === 'audio' ? [e.data.index] : []));
      expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it('stores a stopped reply and speaks only what was written before the model failed', async () => {
      const sessionId = await startSession();
      const res = await postTurn(baseUrl, userId, sessionId, {
        text: `hi ${FAKE_TRIGGERS.FAIL_AFTER_TEXT}`,
        voice: true,
      });
      const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
      expect(names(events)).toContain('error');
      expect(names(events).indexOf('done')).toBeLessThan(names(events).indexOf('error'));
      expect(events.filter((e) => e.event === 'audio').length).toBe(
        events.filter((e) => e.event === 'sentence').length,
      );
    });
  });

  describe('spoken turn', () => {
    it('speaks the reply to a recording unless voice is false', async () => {
      const sessionId = await startSession();
      const spoken = parseSse(
        await (await postAudioTurn(baseUrl, userId, sessionId, 'say:I like football')).text(),
      ).map((e) => TurnStreamEvent.parse(e));
      expect(names(spoken)).toContain('audio');

      const silent = parseSse(
        await (
          await postAudioTurn(baseUrl, userId, sessionId, 'say:I like tennis', { voice: false })
        ).text(),
      ).map((e) => TurnStreamEvent.parse(e));
      expect(names(silent)).not.toContain('audio');
    });
  });

  describe('GET /sessions/:id/messages/:messageId/speech (replay)', () => {
    async function partnerMessageId(sessionId: string, seq = 1): Promise<string> {
      const message = t.store.messagesOf(sessionId).find((m) => m.seq === seq);
      return message?.id ?? '';
    }

    const get = (sessionId: string, messageId: string, user = userId) =>
      fetch(`${baseUrl}/sessions/${sessionId}/messages/${messageId}/speech`, {
        headers: { [USER_ID_HEADER]: user },
      });

    it('streams one NDJSON line per sentence, in order, and stores nothing', async () => {
      const sessionId = await startSession();
      const before = t.store.messagesOf(sessionId).length;
      const res = await get(sessionId, await partnerMessageId(sessionId));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/x-ndjson');
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      const lines = (await res.text())
        .split('\n')
        .filter(Boolean)
        .map((line) => ReplaySentence.parse(JSON.parse(line)));
      expect(lines.length).toBeGreaterThan(1); // the opener is several sentences
      expect(lines.map((l) => l.index)).toEqual(lines.map((_, i) => i));
      expect(lines.every((l) => l.audioBase64 !== null)).toBe(true);
      expect(t.store.messagesOf(sessionId)).toHaveLength(before);
    });

    it('uses the learner voice and speed as they are now', async () => {
      const sessionId = await startSession();
      const id = await partnerMessageId(sessionId);
      t.learners.preferredVoice = 'am_michael';
      t.learners.speechRate = 'slow';
      try {
        await (await get(sessionId, id)).text();
        expect(t.speech.synthesized.at(-1)).toMatchObject({ voice: 'am_michael', speed: 'slow' });
      } finally {
        t.learners.preferredVoice = 'af_heart';
        t.learners.speechRate = 'normal';
      }
    });

    it('gives null audio for a sentence that cannot be made and still ends the stream', async () => {
      t.speech.failSynthesis = true;
      const sessionId = await startSession();
      const res = await get(sessionId, await partnerMessageId(sessionId));
      const lines = (await res.text()).split('\n').filter(Boolean);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.every((l) => ReplaySentence.parse(JSON.parse(l)).audioBase64 === null)).toBe(
        true,
      );
    });

    it('answers 404 for another learner, a learner message, or an unknown message', async () => {
      const sessionId = await startSession();
      await turn(sessionId, { text: 'hello', voice: false });
      const opener = await partnerMessageId(sessionId, 1);
      const learnerMessage = await partnerMessageId(sessionId, 2);
      expect((await get(sessionId, opener, randomUUID())).status).toBe(404);
      expect((await get(sessionId, learnerMessage)).status).toBe(404);
      expect((await get(sessionId, randomUUID())).status).toBe(404);
      expect((await get(sessionId, 'not-a-uuid')).status).toBe(404);
      expect((await get(randomUUID(), opener)).status).toBe(404);
    });

    it('speaks a sentence the fake cannot make as null without failing the others', async () => {
      const sessionId = await startSession();
      const message = t.store.messagesOf(sessionId).find((m) => m.seq === 1);
      if (message)
        message.content = `Hello there my friend. Another ${TTS_FAIL_MARKER} long sentence.`;
      const lines = (await (await get(sessionId, message?.id ?? '')).text())
        .split('\n')
        .filter(Boolean)
        .map((l) => ReplaySentence.parse(JSON.parse(l)));
      expect(lines.map((l) => l.audioBase64 === null)).toEqual([false, true]);
    });
  });
});
