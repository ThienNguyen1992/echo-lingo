import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import { quoted } from '../common/quote-data';
import { hasVietnameseLetters, isMostlyVietnamese } from '../common/vietnamese';
import type { ConversationConfig } from '../config/env.schema';
import { StructuredLlm } from '../llm/structured-llm';
import { PromptBundle } from '../prompts/prompt-bundle';
import { SentenceChunker } from '../speech/sentence-chunker';

const CORRECTION_MAX = 300;

const ExplanationCheck = z.object({
  asked: z.string(),
  answer: z.string(),
  wrong: z.boolean(),
  correctionVi: z.string().nullable(),
});
const CHECK_JSON_SCHEMA = z.toJSONSchema(ExplanationCheck) as Record<string, unknown>;

/** The learner asks about a word, a phrase or a rule. */
const ASKS =
  /what.{0,60}\bmean|meaning of|how (do|can|would) (i|you|we) say|difference between|nghĩa|là gì|nói sao|tiếng anh|giải thích|khi nào dùng/iu;
/** Chinese, Japanese and Korean letters: a small local model slips into them. */
const OTHER_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** True when the reply explains a word or a rule, so a mistake in it would be learned. */
export function explainsSomething(learner: string, reply: string): boolean {
  if (ASKS.test(learner)) return true;
  const chunker = new SentenceChunker();
  return [...chunker.push(reply), ...chunker.flush()].some(isMostlyVietnamese);
}

/**
 * Reads a finished reply again with a second model call and answers the right explanation when the
 * partner taught something wrong, else null. It only knows the `StructuredLlm` port. A failure, a
 * timeout or an unusable answer is null: the reply then stays as it is. Never logs what was said.
 */
@Injectable()
export class ExplanationChecker {
  private readonly logger = new Logger(ExplanationChecker.name);

  constructor(
    private readonly llm: StructuredLlm,
    private readonly bundle: PromptBundle,
    @Inject(APP_CONFIG)
    private readonly config: Pick<ConversationConfig, 'CORRECTION_ANALYSIS_TIMEOUT_MS'>,
  ) {}

  async correctionFor(learner: string, reply: string, signal: AbortSignal): Promise<string | null> {
    const started = Date.now();
    try {
      const answer = await this.llm.generateObject(
        {
          purpose: 'explanation_check',
          systemInstruction: this.bundle.part('explanation-check'),
          input: [`Learner: ${quoted(learner)}`, `Partner: ${quoted(reply)}`].join('\n'),
          jsonSchema: CHECK_JSON_SCHEMA,
        },
        AbortSignal.any([signal, AbortSignal.timeout(this.config.CORRECTION_ANALYSIS_TIMEOUT_MS)]),
      );
      const { wrong, correctionVi } = ExplanationCheck.parse(answer);
      this.logger.log(`checked one explanation: wrong=${wrong} in ${Date.now() - started} ms`);
      return wrong ? usable(correctionVi) : null;
    } catch (error) {
      if (!signal.aborted) {
        this.logger.warn(`check failed (${error instanceof Error ? error.name : typeof error})`);
      }
      return null;
    }
  }
}

/** One short Vietnamese line, or nothing. */
function usable(correction: string | null): string | null {
  const text = correction?.replace(/\s+/g, ' ').trim() ?? '';
  if (!text || text.length > CORRECTION_MAX) return null;
  return hasVietnameseLetters(text) && !OTHER_SCRIPT.test(text) ? text : null;
}
