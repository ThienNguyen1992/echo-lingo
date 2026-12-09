import { SttResult, Voice } from '@echo-lingo/contracts';
import type { TtsRequest } from '@echo-lingo/contracts';
import { APP_CONFIG, ApiException, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import CircuitBreaker from 'opossum';
import { z } from 'zod';

import type { ConversationConfig } from '../config/env.schema';

import { SpeechClient } from './speech-client';
import type { SpeechCallOptions, SynthesizedSpeech } from './speech-client';

type SpeechConfig = Pick<
  ConversationConfig,
  'SPEECH_SVC_URL' | 'STT_TIMEOUT_MS' | 'TTS_TIMEOUT_MS'
>;

/** A 5xx from speech-svc: counts against the breaker (a 4xx is the learner's audio, not an outage). */
class SpeechServerError extends Error {
  constructor(readonly status: number) {
    super(`speech-svc answered ${status}`);
  }
}

const isAbort = (error: unknown): boolean =>
  (error as { name?: unknown } | null)?.name === 'AbortError';

/**
 * Adapter pattern: `SpeechClient` on speech-svc's HTTP API, through the shared `HttpClient`
 * (request id, per-call deadline) and a circuit breaker (`opossum`, Decorator) that fails fast
 * while speech-svc keeps failing. No retry here: a sentence is retried once by the ordered
 * synthesis queue, and a recording is never sent twice (research R5). Neither audio nor text is
 * ever logged (FR-028).
 */
@Injectable()
export class HttpSpeechClient extends SpeechClient {
  private readonly logger = new Logger(HttpSpeechClient.name);
  private readonly breaker: CircuitBreaker<[HttpRequest], Response>;

  constructor(
    @Inject(HTTP_CLIENT) private readonly http: HttpClient,
    @Inject(APP_CONFIG) private readonly config: SpeechConfig,
  ) {
    super();
    this.breaker = new CircuitBreaker((request: HttpRequest) => this.send(request), {
      timeout: false,
      volumeThreshold: 5,
      errorThresholdPercentage: 50,
      resetTimeout: 15_000,
      allowWarmUp: false,
      errorFilter: isAbort,
    });
    this.breaker.on('open', () => this.logger.warn('speech circuit breaker opened'));
    this.breaker.on('close', () => this.logger.log('speech circuit breaker closed'));
  }

  async transcribe(
    audio: Uint8Array,
    mime: string,
    { signal }: SpeechCallOptions = {},
  ): Promise<SttResult> {
    const form = new FormData();
    form.append('audio', new Blob([Buffer.from(audio)], { type: mime }), 'recording');
    let response: Response;
    try {
      response = await this.breaker.fire({
        method: 'POST',
        url: this.url('/stt'),
        body: form,
        signal,
        timeoutMs: this.config.STT_TIMEOUT_MS,
        retry: false,
      });
    } catch (error) {
      this.logFailure('stt', error);
      throw sttUnavailable();
    }
    if (response.status === 413) {
      throw new ApiException(413, 'AUDIO_TOO_LARGE', 'The recording is too large');
    }
    if (response.status === 422) {
      throw new ApiException(422, 'AUDIO_INVALID', 'The recording could not be read');
    }
    if (!response.ok) {
      this.logger.warn(`speech-svc answered ${response.status} to POST /stt`);
      throw sttUnavailable();
    }
    const result = SttResult.safeParse(await response.json().catch(() => null));
    if (!result.success) throw sttUnavailable();
    return result.data;
  }

  async synthesize(
    request: TtsRequest,
    { signal }: SpeechCallOptions = {},
  ): Promise<SynthesizedSpeech | null> {
    try {
      const response = await this.breaker.fire({
        method: 'POST',
        url: this.url('/tts'),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal,
        timeoutMs: this.config.TTS_TIMEOUT_MS,
        retry: false,
      });
      if (!response.ok) {
        this.logger.warn(`speech-svc answered ${response.status} to POST /tts`);
        return null;
      }
      return {
        audio: Buffer.from(await response.arrayBuffer()),
        mime: response.headers.get('content-type')?.split(';')[0]?.trim() || 'audio/ogg',
        durationMs: Number(response.headers.get('x-audio-duration-ms')) || 0,
      };
    } catch (error) {
      if (!signal?.aborted) this.logFailure('tts', error);
      return null;
    }
  }

  async voices(): Promise<Voice[]> {
    const response = await this.http.send({ method: 'GET', url: this.url('/voices') });
    if (!response.ok) {
      throw new ApiException(503, 'UPSTREAM_UNAVAILABLE', 'The voices are not available');
    }
    return z.array(Voice).parse(await response.json());
  }

  private async send(request: HttpRequest): Promise<Response> {
    const response = await this.http.send(request);
    if (response.status >= 500) {
      await response.body?.cancel();
      throw new SpeechServerError(response.status);
    }
    return response;
  }

  private url(path: string): URL {
    return new URL(path, this.config.SPEECH_SVC_URL);
  }

  private logFailure(call: 'stt' | 'tts', error: unknown): void {
    const open = (error as { code?: unknown } | null)?.code === 'EOPENBREAKER';
    const reason = open ? 'circuit open' : error instanceof Error ? error.name : 'error';
    this.logger.warn(`speech-svc ${call} failed: ${reason}`);
  }
}

function sttUnavailable(): ApiException {
  return new ApiException(
    503,
    'STT_UNAVAILABLE',
    'Speech recognition is not available, please type your message',
  );
}
