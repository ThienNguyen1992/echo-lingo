import { GrammarResult } from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

/** The message repaired by the grammar model: `possible` with all it doubts, `certain` with less. */
export interface GrammarOpinion {
  possible: string;
  certain: string;
}

/** Port: a second opinion on the grammar of a message, from a model that does nothing else. */
export abstract class GrammarChecker {
  /** Null when there is no opinion (no such model here, or too slow). It never throws. */
  abstract check(message: string, signal: AbortSignal): Promise<GrammarOpinion | null>;
}

/** About 0.4 s for a sentence on a CPU, beside the rewrite; the review goes on without an opinion after this. */
const TIMEOUT_MS = 4_000;

/** Adapter pattern: the port on pronunciation-svc's `POST /assess/grammar`, where torch already is. */
@Injectable()
export class HttpGrammarChecker extends GrammarChecker {
  private readonly logger = new Logger(GrammarChecker.name);

  constructor(
    @Inject(HTTP_CLIENT) private readonly http: HttpClient,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'PRONUNCIATION_SVC_URL'>,
  ) {
    super();
  }

  async check(message: string, signal: AbortSignal): Promise<GrammarOpinion | null> {
    try {
      const response = await this.http.send({
        method: 'POST',
        url: new URL('/assess/grammar', this.config.PRONUNCIATION_SVC_URL),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: message }),
        signal,
        timeoutMs: TIMEOUT_MS,
        retry: false,
      });
      if (response.ok) {
        const { possible, certain } = GrammarResult.parse(await response.json());
        return possible === null || certain === null ? null : { possible, certain };
      }
      this.logger.warn(`no second opinion on the grammar: status ${response.status}`);
    } catch (error) {
      // The error kind only: the text of an error can quote the learner's message.
      const kind = error instanceof Error ? error.name : typeof error;
      this.logger.warn(`no second opinion on the grammar: ${kind}`);
    }
    return null;
  }
}
