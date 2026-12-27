import { Injectable } from '@nestjs/common';

import { ConversationModeRegistry } from '../../modes/mode.registry';
import { TargetWordMatcher } from '../../vocabulary/target-word-matcher';
import { ReviewWordsClient } from '../../weaknesses/review-words.client';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** An extra: the reply does not wait longer than this for the words. */
const TIMEOUT_MS = 300;

/**
 * Chain of Responsibility link: the words the learner has to review soon, so that the partner can bring
 * one back when it fits. Runs after `McStageStep`: only the main part of a talk uses them. A word that
 * somebody already said in this talk is left out, so none is pushed twice. The review queue is only read,
 * and without an answer the reply goes on without words.
 */
@Injectable()
export class RecallReviewWordsStep extends TurnStep {
  readonly name = 'recall-review-words';

  constructor(
    private readonly modes: ConversationModeRegistry,
    private readonly reviewWords: ReviewWordsClient,
    private readonly matcher: TargetWordMatcher,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    if (this.wanted(context)) {
      const words = await this.reviewWords.words(context.session.userId, TIMEOUT_MS);
      const talk = [...context.history.map((turn) => turn.text), context.input].join('\n');
      const said = this.matcher.match(
        talk,
        words.map((text) => ({ text, forms: [] })),
      );
      context.reviewWords = words.filter((word) => !said.includes(word));
    }
    await next();
  }

  /** Without a profile user-svc is not answering, and the words live there too. */
  private wanted({ session, stage, profile }: TurnContext): boolean {
    const main = !stage || stage.stage === 'main';
    return main && profile !== undefined && this.modes.get(session.mode).usesReviewWords;
  }
}
