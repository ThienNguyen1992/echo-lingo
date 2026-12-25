import { describe, expect, it } from 'vitest';

import {
  AUDIO_MAX_BYTES,
  AUDIO_MIME_TYPES,
  CLIENT_EVENTS,
  ClientPayloads,
  Message,
  RepeatNotice,
  ReplaySentence,
  SERVER_EVENTS,
  ServerPayloads,
  SttResult,
  TTS_TEXT_MAX,
  TtsRequest,
  TurnRequest,
  TurnStreamEvent,
  VOICE_IDS,
  Voice,
  isAllowedAudioMime,
} from '../src/index.js';

// T008 (feature 004): shapes of a spoken turn, the replay and speech-svc's internal API.

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const AUDIO = Buffer.from('opus').toString('base64');
const MESSAGE = {
  id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e12',
  seq: 1,
  author: 'learner',
  content: 'I went to the market.',
  state: 'complete',
  createdAt: '2026-12-09T08:00:00.000Z',
} as const;

describe('audio limits and MIME types', () => {
  it('lists the five browser formats and ignores codec parameters and case', () => {
    expect(AUDIO_MIME_TYPES).toHaveLength(5);
    for (const mime of [
      'audio/webm',
      'audio/webm;codecs=opus',
      'AUDIO/OGG; codecs=opus',
      'audio/wav',
    ]) {
      expect(isAllowedAudioMime(mime)).toBe(true);
    }
    for (const mime of ['audio/flac', 'video/webm', 'text/plain', '']) {
      expect(isAllowedAudioMime(mime)).toBe(false);
    }
  });
});

describe('turn:audio (client → server)', () => {
  const schema = ClientPayloads[CLIENT_EVENTS.TURN_AUDIO];

  it('accepts 1 byte to 10 MB of an allowed type, with an optional voice flag', () => {
    const ok = { sessionId: SESSION_ID, audio: new ArrayBuffer(1), mime: 'audio/webm;codecs=opus' };
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, voice: false }).success).toBe(true);
    expect(schema.safeParse({ ...ok, audio: new ArrayBuffer(AUDIO_MAX_BYTES) }).success).toBe(true);
  });

  it('refuses empty or oversized audio and unsupported types', () => {
    const base = { sessionId: SESSION_ID, audio: new ArrayBuffer(10), mime: 'audio/webm' };
    expect(schema.safeParse({ ...base, audio: new ArrayBuffer(0) }).success).toBe(false);
    expect(schema.safeParse({ ...base, audio: new ArrayBuffer(AUDIO_MAX_BYTES + 1) }).success).toBe(
      false,
    );
    expect(schema.safeParse({ ...base, mime: 'audio/flac' }).success).toBe(false);
  });

  it('lets typed turns carry the voice flag too', () => {
    const schemaText = ClientPayloads[CLIENT_EVENTS.TURN_TEXT];
    expect(schemaText.parse({ sessionId: SESSION_ID, text: 'hi', voice: false }).voice).toBe(false);
    expect(TurnRequest.parse({ text: 'hi' })).toEqual({ text: 'hi' });
    expect(TurnRequest.safeParse({ text: 'hi', voice: 'no' }).success).toBe(false);
  });
});

describe('spoken reply events (server → client)', () => {
  it('sends a sentence, then its audio, which may be null (no audio for it)', () => {
    expect(
      ServerPayloads[SERVER_EVENTS.REPLY_SENTENCE].parse({ index: 0, text: 'Hi.' }).index,
    ).toBe(0);
    const audio = ServerPayloads[SERVER_EVENTS.REPLY_AUDIO];
    expect(audio.parse({ index: 0, audioBase64: AUDIO, mime: 'audio/ogg' }).audioBase64).toBe(
      AUDIO,
    );
    expect(audio.parse({ index: 1, audioBase64: null, mime: 'audio/ogg' }).audioBase64).toBeNull();
    expect(audio.safeParse({ index: -1, audioBase64: AUDIO, mime: 'audio/ogg' }).success).toBe(
      false,
    );
    expect(audio.safeParse({ index: 0, audioBase64: '***', mime: 'audio/ogg' }).success).toBe(
      false,
    );
  });

  it('sends the transcript before the stored message', () => {
    expect(ServerPayloads[SERVER_EVENTS.TURN_TRANSCRIPT].parse({ text: 'hello' })).toEqual({
      text: 'hello',
    });
  });
});

describe('repeat notice (not understood)', () => {
  it('carries the phrase, optional audio and the count of consecutive failures', () => {
    const notice = {
      text: 'Sorry, could you say that again?',
      audioBase64: AUDIO,
      mime: 'audio/ogg',
      attempts: 1,
    };
    expect(RepeatNotice.parse(notice).attempts).toBe(1);
    expect(
      ServerPayloads[SERVER_EVENTS.TURN_REPEAT].parse({ ...notice, audioBase64: null }).audioBase64,
    ).toBeNull();
    expect(RepeatNotice.safeParse({ ...notice, attempts: 0 }).success).toBe(false);
    expect(RepeatNotice.safeParse({ ...notice, text: '' }).success).toBe(false);
  });
});

describe('Message (voice fields)', () => {
  it('defaults to no recording for typed messages and keeps the duration of spoken ones', () => {
    expect(Message.parse(MESSAGE)).toMatchObject({ hasRecording: false, audioDurationMs: null });
    expect(Message.parse({ ...MESSAGE, hasRecording: true, audioDurationMs: 4200 })).toMatchObject({
      hasRecording: true,
      audioDurationMs: 4200,
    });
    expect(Message.safeParse({ ...MESSAGE, audioDurationMs: -1 }).success).toBe(false);
  });
});

describe('internal turn stream', () => {
  it('adds transcript, sentence, audio and repeat events', () => {
    const events = [
      { event: 'transcript', data: { text: 'hello', durationMs: 1800 } },
      { event: 'sentence', data: { index: 0, text: 'Hi.' } },
      { event: 'audio', data: { index: 0, audioBase64: AUDIO, mime: 'audio/ogg' } },
      {
        event: 'repeat',
        data: { text: 'Pardon?', audioBase64: null, mime: 'audio/ogg', attempts: 2 },
      },
    ];
    for (const event of events) expect(TurnStreamEvent.safeParse(event).success).toBe(true);
    expect(TurnStreamEvent.safeParse({ event: 'audio', data: { index: 0 } }).success).toBe(false);
  });

  it('knows the three voice error codes', () => {
    for (const code of ['STT_UNAVAILABLE', 'AUDIO_TOO_LARGE', 'AUDIO_INVALID']) {
      expect(
        TurnStreamEvent.safeParse({ event: 'error', data: { code, message: 'x' } }).success,
      ).toBe(true);
    }
  });
});

describe('ReplaySentence (NDJSON line)', () => {
  it('is a sentence with its text and audio', () => {
    expect(
      ReplaySentence.parse({ index: 2, text: 'Nice.', audioBase64: AUDIO, mime: 'audio/ogg' }).text,
    ).toBe('Nice.');
    expect(
      ReplaySentence.safeParse({ index: 2, audioBase64: AUDIO, mime: 'audio/ogg' }).success,
    ).toBe(false);
  });
});

describe('speech-svc bodies', () => {
  it('describes a recognition result and keeps confidence within 0..1', () => {
    const result = {
      text: 'hello',
      words: [{ word: 'hello', start: 0.1, end: 0.5 }],
      confidence: 0.9,
      durationSec: 1.2,
    };
    expect(SttResult.parse(result).words).toHaveLength(1);
    expect(SttResult.parse({ text: '', words: [], confidence: 0, durationSec: 0.4 }).text).toBe('');
    expect(SttResult.safeParse({ ...result, confidence: 1.1 }).success).toBe(false);
  });

  it('accepts a TTS request of 1 to 500 characters with a known voice and speed', () => {
    const ok = { text: 'Hello', voice: 'af_heart', speed: 'slow' };
    expect(TtsRequest.safeParse(ok).success).toBe(true);
    expect(TtsRequest.safeParse({ ...ok, text: 'a'.repeat(TTS_TEXT_MAX) }).success).toBe(true);
    for (const bad of [
      { text: '' },
      { text: 'a'.repeat(TTS_TEXT_MAX + 1) },
      { voice: 'xx_unknown' },
      { speed: 'fast' },
    ]) {
      expect(TtsRequest.safeParse({ ...ok, ...bad }).success).toBe(false);
    }
    for (const voice of VOICE_IDS) {
      expect(TtsRequest.safeParse({ ...ok, voice }).success).toBe(true);
    }
  });

  it('lists voices with the same ids as the profile', () => {
    expect(Voice.parse({ id: VOICE_IDS[0], name: 'Heart', gender: 'female' }).id).toBe('af_heart');
    expect(Voice.parse({ id: VOICE_IDS[2], name: 'Emma', gender: 'female' }).id).toBe('bf_emma');
    expect(Voice.safeParse({ id: 'zz', name: 'Z', gender: 'female' }).success).toBe(false);
  });
});
