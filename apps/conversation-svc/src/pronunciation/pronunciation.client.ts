import { AsSaidResult, CustomAssessmentResult, USER_ID_HEADER } from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { z } from 'zod';

import type { ConversationConfig } from '../config/env.schema';

interface Recording {
  data: Uint8Array;
  mime: string;
}

/** Port: how clearly a recording says a sentence (pronunciation-svc owns the scoring, Principle I). */
export abstract class PronunciationClient {
  /** The scoring, or null when the service cannot give one. It never throws. */
  abstract assess(
    userId: string,
    recording: Recording,
    text: string,
    signal: AbortSignal,
  ): Promise<CustomAssessmentResult | null>;

  /**
   * The recognised text without the -ed and -s endings the learner did not say; unchanged when the
   * service cannot tell. It never throws.
   */
  abstract asSaid(
    userId: string,
    recording: Recording,
    text: string,
    signal: AbortSignal,
  ): Promise<string>;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): the port on pronunciation-svc's
 * `POST /assess/custom` and `/assess/endings`, which keep neither the recording nor the sentence.
 */
@Injectable()
export class HttpPronunciationClient extends PronunciationClient {
  private readonly logger = new Logger(PronunciationClient.name);

  constructor(
    @Inject(HTTP_CLIENT) private readonly http: HttpClient,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'PRONUNCIATION_SVC_URL'>,
  ) {
    super();
  }

  assess(userId: string, recording: Recording, text: string, signal: AbortSignal) {
    const call = { userId, recording, text, signal, timeoutMs: ASSESS_TIMEOUT_MS };
    return this.post('/assess/custom', CustomAssessmentResult, call);
  }

  async asSaid(userId: string, recording: Recording, text: string, signal: AbortSignal) {
    const call = { userId, recording, text, signal, timeoutMs: ENDINGS_TIMEOUT_MS };
    return (await this.post('/assess/endings', AsSaidResult, call))?.text ?? text;
  }

  private async post<T>(path: string, schema: z.ZodType<T>, call: Call): Promise<T | null> {
    const { data, mime } = call.recording;
    const form = new FormData();
    form.append('audio', new Blob([Buffer.from(data)], { type: mime }), 'recording');
    form.append('text', call.text);
    try {
      const response = await this.http.send({
        method: 'POST',
        url: new URL(path, this.config.PRONUNCIATION_SVC_URL),
        headers: { [USER_ID_HEADER]: call.userId },
        body: form,
        signal: call.signal,
        timeoutMs: call.timeoutMs,
        retry: false,
      });
      if (!response.ok) return this.noAnswer(path, `answered ${response.status}`);
      const result = schema.safeParse(await response.json());
      return result.success ? result.data : this.noAnswer(path, 'unexpected body');
    } catch {
      return this.noAnswer(path, 'unreachable or too slow');
    }
  }

  /** Never logs the body or the error text: they could hold learner data (FR-028). */
  private noAnswer(path: string, reason: string): null {
    this.logger.warn(`no answer from pronunciation-svc ${path}: ${reason}`);
    return null;
  }
}

/** A sentence takes about a second; the caller's own signal limits all of them together. */
const ASSESS_TIMEOUT_MS = 10_000;
/** The learner waits for this one before the reply starts; it takes about 0.1 s for each second of speech. */
const ENDINGS_TIMEOUT_MS = 2_000;

interface Call {
  userId: string;
  recording: Recording;
  text: string;
  signal: AbortSignal;
  timeoutMs: number;
}
