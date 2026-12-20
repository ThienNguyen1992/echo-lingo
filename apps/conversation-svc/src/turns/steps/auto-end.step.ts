import { Injectable, Logger } from '@nestjs/common';

import { SessionsService } from '../../sessions/sessions.service';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Feature 009 (FR-005, research R4): once the closing reply is stored as complete, the session ends
 * by itself through the same `end` as the Kết thúc button, so the `session.ended` event and the
 * report of feature 010 are the ones that already exist. A closing reply that was stopped does
 * not end it; the next turn writes the closing again. If ending fails the session stays open and
 * the learner can still end it.
 *
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * the last step of every guided turn.
 */
@Injectable()
export class AutoEndStep extends TurnStep {
  readonly name = 'auto-end';
  private readonly logger = new Logger(AutoEndStep.name);

  constructor(private readonly sessions: SessionsService) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    if (context.stage?.stage === 'closing' && context.partnerMessage?.state === 'complete') {
      await this.end(context);
    }
    await next();
  }

  private async end({ session, emit }: TurnContext): Promise<void> {
    try {
      const summary = await this.sessions.end(session.userId, session.id);
      emit.ended({
        durationSec: summary.durationSec ?? 0,
        turnCount: summary.turnCount,
        targetWords: summary.targetWords ?? null,
      });
      this.logger.log(`session ${session.id} ended after the closing`);
    } catch (error) {
      this.logger.warn(`session ${session.id} could not end after the closing: ${String(error)}`);
    }
  }
}
