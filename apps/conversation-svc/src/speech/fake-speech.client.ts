import type { SttResult, TtsRequest, Voice } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';

import { SpeechClient } from './speech-client';
import type { SpeechCallOptions, SynthesizedSpeech } from './speech-client';

/** In a sentence, this marker makes the fake fail to make its speech (no audio for it). */
export const TTS_FAIL_MARKER = '[tts-fail]';

/**
 * A scripted `SpeechClient` for tests and CI (no speech-svc, no model). What a "recording" says is
 * written in its bytes as text:
 *
 * - `say:<text>` → recognised as `<text>` (confidence 0.9)
 * - `unclear:<text>` → recognised as `<text>` with confidence 0.1 (below the usual threshold)
 * - `silence` → no speech found (empty text)
 * - `fail` → `STT_UNAVAILABLE` · `invalid` → `AUDIO_INVALID` · `toolarge` → `AUDIO_TOO_LARGE`
 *
 * Speech is the text itself as bytes (`audio:<text>`), `audio/ogg`, 60 ms per character.
 */
export class FakeSpeechClient extends SpeechClient {
  /** Every sentence asked for, in call order. */
  readonly synthesized: TtsRequest[] = [];
  transcribeCalls = 0;
  /** How long speech for a sentence takes, in ms (tests set it to force out-of-order results). */
  synthesisDelayMs: (text: string) => number = () => 0;
  /** True makes every speech request fail (speech-svc down). */
  failSynthesis = false;
  /** Replaces the voices list. */
  voiceList: Voice[] = [
    { id: 'af_heart', name: 'Heart', gender: 'female' },
    { id: 'am_michael', name: 'Michael', gender: 'male' },
    { id: 'bf_emma', name: 'Emma', gender: 'female' },
    { id: 'bm_george', name: 'George', gender: 'male' },
  ];

  transcribe(audio: Uint8Array): Promise<SttResult> {
    this.transcribeCalls += 1;
    const script = Buffer.from(audio).toString('utf8');
    if (script === 'fail')
      return Promise.reject(stt(503, 'STT_UNAVAILABLE', 'Recognition is down'));
    if (script === 'invalid') return Promise.reject(stt(422, 'AUDIO_INVALID', 'Not audio'));
    if (script === 'toolarge') return Promise.reject(stt(413, 'AUDIO_TOO_LARGE', 'Too large'));
    const heard = /^(say|unclear):(.*)$/s.exec(script);
    if (!heard?.[2]) return Promise.resolve({ text: '', words: [], confidence: 0, durationSec: 1 });
    const text = heard[2].trim();
    const tokens = text.split(/\s+/);
    return Promise.resolve({
      text,
      words: tokens.map((word, i) => ({ word, start: i * 0.4, end: i * 0.4 + 0.35 })),
      confidence: heard[1] === 'say' ? 0.9 : 0.1,
      durationSec: Math.max(0.5, tokens.length * 0.4),
    });
  }

  async synthesize(
    request: TtsRequest,
    { signal }: SpeechCallOptions = {},
  ): Promise<SynthesizedSpeech | null> {
    this.synthesized.push(request);
    const wait = this.synthesisDelayMs(request.text);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if (signal?.aborted) return null;
    if (this.failSynthesis || request.text.includes(TTS_FAIL_MARKER)) return null;
    return {
      audio: Buffer.from(`audio:${request.text}`),
      mime: 'audio/ogg',
      durationMs: request.text.length * 60,
    };
  }

  voices(): Promise<Voice[]> {
    return Promise.resolve(this.voiceList);
  }
}

function stt(status: number, code: string, message: string): ApiException {
  return new ApiException(status, code, message);
}
