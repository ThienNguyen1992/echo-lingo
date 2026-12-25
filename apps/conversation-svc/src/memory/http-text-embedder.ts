import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type CircuitBreaker from 'opossum';
import { z } from 'zod';

import type { ConversationConfig } from '../config/env.schema';
import { failureReason, speechBreaker } from '../speech/speech-breaker';

import { EMBEDDING_DIMENSIONS, TextEmbedder } from './text-embedder';
import type { EmbedOptions } from './text-embedder';

const Vectors = z.object({ vectors: z.array(z.array(z.number()).length(EMBEDDING_DIMENSIONS)) });

/**
 * Adapter pattern: `TextEmbedder` on speech-svc's `POST /embeddings`. Its own circuit breaker, so
 * failing vectors never stop listening and speaking. The texts are never logged (FR-018).
 */
@Injectable()
export class HttpTextEmbedder extends TextEmbedder {
  private readonly logger = new Logger(HttpTextEmbedder.name);
  private readonly breaker: CircuitBreaker<[HttpRequest], Response>;

  constructor(
    @Inject(HTTP_CLIENT) http: HttpClient,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'SPEECH_SVC_URL'>,
  ) {
    super();
    this.breaker = speechBreaker(http, this.logger, 'embedding');
  }

  async embed(texts: string[], { timeoutMs, signal }: EmbedOptions): Promise<number[][] | null> {
    try {
      const response = await this.breaker.fire({
        method: 'POST',
        url: new URL('/embeddings', this.config.SPEECH_SVC_URL),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ texts }),
        signal,
        timeoutMs,
        retry: false,
      });
      const body = response.ok ? Vectors.safeParse(await response.json()) : null;
      if (body?.success && body.data.vectors.length === texts.length) return body.data.vectors;
      this.logger.warn(`speech-svc answered ${response.status} without usable vectors`);
    } catch (error) {
      if (!signal?.aborted) this.logger.warn(`embedding failed: ${failureReason(error)}`);
    }
    return null;
  }
}
