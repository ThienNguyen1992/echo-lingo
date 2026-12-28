import { CustomAssessmentResult, USER_ID_HEADER } from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';
import type { StoredRecording } from '../recordings/recording-storage';

/** Port: how clearly a recording says a sentence (pronunciation-svc owns the scoring, Principle I). */
export abstract class PronunciationClient {
  /** The scoring, or null when the service cannot give one. It never throws. */
  abstract assess(
    userId: string,
    recording: StoredRecording,
    text: string,
    signal: AbortSignal,
  ): Promise<CustomAssessmentResult | null>;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): the port on pronunciation-svc's
 * `POST /assess/custom`, which keeps neither the recording nor the sentence.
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

  async assess(
    userId: string,
    { data, mime }: StoredRecording,
    text: string,
    signal: AbortSignal,
  ): Promise<CustomAssessmentResult | null> {
    const form = new FormData();
    form.append('audio', new Blob([Buffer.from(data)], { type: mime }), 'recording');
    form.append('text', text);
    try {
      const response = await this.http.send({
        method: 'POST',
        url: new URL('/assess/custom', this.config.PRONUNCIATION_SVC_URL),
        headers: { [USER_ID_HEADER]: userId },
        body: form,
        signal,
        timeoutMs: ASSESS_TIMEOUT_MS,
        retry: false,
      });
      if (!response.ok) return this.noScore(`answered ${response.status}`);
      const result = CustomAssessmentResult.safeParse(await response.json());
      return result.success ? result.data : this.noScore('unexpected body');
    } catch {
      return this.noScore('unreachable or too slow');
    }
  }

  /** Never logs the body or the error text: they could hold learner data (FR-028). */
  private noScore(reason: string): null {
    this.logger.warn(`no pronunciation score: pronunciation-svc ${reason}`);
    return null;
  }
}

/** A sentence takes about a second; the caller's own signal limits all of them together. */
const ASSESS_TIMEOUT_MS = 10_000;
