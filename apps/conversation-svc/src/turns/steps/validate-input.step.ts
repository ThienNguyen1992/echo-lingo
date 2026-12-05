import { TurnRequest } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Trims the learner text and checks 1–1,000 characters (data-model.md Message.content, FR-003).
 * Throws before the stream opens, so the gateway gets 400 VALIDATION_FAILED as JSON.
 */
@Injectable()
export class ValidateInputStep extends TurnStep {
  readonly name = 'validate-input';

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    context.input = TurnRequest.parse(context.body ?? {}).text;
    await next();
  }
}
