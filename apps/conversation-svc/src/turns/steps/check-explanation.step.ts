import { Injectable } from '@nestjs/common';

import { ExplanationChecker, explainsSomething } from '../../explanations/explanation-checker';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * A reply that explains a word or a rule is read again before it is stored. When it taught something
 * wrong, the right answer is added under it as part of the reply, so the page, the history and the
 * model's next turn all have it. Other replies are not checked and wait for nothing.
 */
@Injectable()
export class CheckExplanationStep extends TurnStep {
  readonly name = 'check-explanation';

  constructor(private readonly checker: ExplanationChecker) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const { input, replyText, signal } = context;
    const finished = !signal.aborted && context.failure === undefined;
    if (finished && explainsSomething(input, replyText)) {
      const correction = await this.checker.correctionFor(input, replyText, signal);
      if (correction && !signal.aborted) {
        const line = `\n\nSửa lại: ${correction}`;
        context.replyText = replyText.trimEnd() + line;
        context.emit.delta(line);
      }
    }
    await next();
  }
}
