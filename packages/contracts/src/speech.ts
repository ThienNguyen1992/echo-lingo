import { z } from 'zod';

import { SpeechRate, VoiceId } from './auth.js';

/**
 * Speech contracts (feature 004, specs/004-voice-conversation/contracts/speech-api.md and
 * voice-api.md): the limits of a spoken turn and the bodies of speech-svc's internal API. The
 * Python service's own OpenAPI types are generated into `generated/speech-svc.ts`.
 */

/** A recording is at most 10 MB and 60 s; the client stops at 60 s and speech-svc checks again. */
export const AUDIO_MAX_BYTES = 10 * 1024 * 1024;
export const AUDIO_MAX_SECONDS = 60;
/** The client drops anything shorter than 500 ms with a hint. */
export const AUDIO_MIN_MS = 500;

/** Browser MIME types accepted for a spoken turn (codec parameters such as `;codecs=opus` allowed). */
export const AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/wav',
  'audio/mp4',
  'audio/mpeg',
] as const;

/** True for an allowed audio MIME type, ignoring case and parameters. */
export function isAllowedAudioMime(mime: string): boolean {
  const base = mime.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return (AUDIO_MIME_TYPES as readonly string[]).includes(base);
}
export const AudioMime = z.string().refine(isAllowedAudioMime, { error: 'unsupported audio type' });

/** Shortest and longest text speech-svc will read aloud in one call. */
export const TTS_TEXT_MAX = 500;

/** One recognised word; times are seconds from the start of the recording (data-model.md Message.words). */
export const SttWord = z.object({
  word: z.string(),
  start: z.number().min(0),
  end: z.number().min(0),
});
export type SttWord = z.infer<typeof SttWord>;

/** `POST /stt` result; `text` is "" and `words` empty when no speech was found. */
export const SttResult = z.object({
  text: z.string(),
  words: z.array(SttWord),
  /** Geometric mean of the word probabilities; the "not understood" decision is conversation-svc's. */
  confidence: z.number().min(0).max(1),
  durationSec: z.number().min(0),
});
export type SttResult = z.infer<typeof SttResult>;

/** An entry of `GET /voices`; ids are the same as `VOICE_IDS`. */
export const Voice = z.object({
  id: VoiceId,
  name: z.string().min(1),
  gender: z.enum(['female', 'male']),
});
export type Voice = z.infer<typeof Voice>;

/** `POST /tts` body. */
export const TtsRequest = z.strictObject({
  text: z.string().min(1).max(TTS_TEXT_MAX),
  voice: VoiceId,
  speed: SpeechRate,
});
export type TtsRequest = z.infer<typeof TtsRequest>;
