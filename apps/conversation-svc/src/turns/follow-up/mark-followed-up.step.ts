import { Injectable } from '@nestjs/common';

import { Clock } from '../../mc/clock';
import { MessageVideoRepository } from '../../persistence/message-video.repository';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Wraps the rest of a follow-up: once a partner message was stored (complete or stopped), the card
 * is marked as followed up, atomically and once (FR-019, FR-021). A reply that failed before any
 * text leaves the card free, so the learner can try again.
 *
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * wraps the steps after it (around-advice), like the speech steps of a spoken turn.
 */
@Injectable()
export class MarkFollowedUpStep extends TurnStep {
  readonly name = 'mark-followed-up';

  constructor(
    private readonly cards: MessageVideoRepository,
    private readonly clock: Clock,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    try {
      await next();
    } finally {
      if (context.followUp && context.partnerMessage) {
        await this.cards.markFollowedUp(context.followUp.id, this.clock.now());
      }
    }
  }
}
