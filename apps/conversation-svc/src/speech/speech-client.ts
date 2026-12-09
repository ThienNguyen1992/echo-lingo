import type { SttResult, TtsRequest, Voice } from '@echo-lingo/contracts';

/** Speech of one sentence as speech-svc made it (opus in Ogg). */
export interface SynthesizedSpeech {
  audio: Buffer;
  mime: string;
  durationMs: number;
}

export interface SpeechCallOptions {
  /** Aborted when the turn is stopped; the call is dropped. */
  signal?: AbortSignal;
}

/**
 * Port to the speech service (Principle III, DIP): turn code depends on this class, never on
 * HTTP. `HttpSpeechClient` is the real adapter; `FakeSpeechClient` scripts it for tests.
 */
export abstract class SpeechClient {
  /**
   * Recognises a recording. Throws `ApiException` with `STT_UNAVAILABLE`, `AUDIO_TOO_LARGE` or
   * `AUDIO_INVALID` (research R5); an empty `text` means no speech was found.
   */
  abstract transcribe(
    audio: Uint8Array,
    mime: string,
    options?: SpeechCallOptions,
  ): Promise<SttResult>;

  /** Speech for one sentence, or null when it could not be made (the reply goes on without it). */
  abstract synthesize(
    request: TtsRequest,
    options?: SpeechCallOptions,
  ): Promise<SynthesizedSpeech | null>;

  /** The voices a learner can pick. */
  abstract voices(): Promise<Voice[]>;
}
