import { once } from 'node:events';

import { Injectable } from '@nestjs/common';

import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Feature 012 (FR-016): once the reply is written, waits for the rest of the delivery started by
 * `DeliverCorrectionsStep`, because the next steps send `done` and the cards come before it
 * (contracts/rest-and-events.md). The analysis has its own time limit, so the wait is short. A stopped
 * turn does not wait: the session is free for the next message at once.
 *
 * Chain of Responsibility (https://refactoring.guru/design-patterns/chain-of-responsibility).
 */
@Injectable()
export class AwaitCorrectionsStep extends TurnStep {
  readonly name = 'await-corrections';

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    if (!context.signal.aborted) {
      await Promise.race([context.delivery, once(context.signal, 'abort')]);
    }
    await next();
  }
}
