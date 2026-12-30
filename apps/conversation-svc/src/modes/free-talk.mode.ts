import type { PartnerRole } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { ConversationModeStrategy } from './conversation-mode.strategy';
import type { ModeContext } from './conversation-mode.strategy';

/**
 * Free talk (US1): no fixed topic; the partner greets the learner and asks about their day, or about
 * something they told it before (feature 016, FR-009).
 */
@Injectable()
export class FreeTalkMode extends ConversationModeStrategy {
  readonly mode = 'free' as const;
  readonly promptParts = ['free-talk'] as const;
  override readonly usesMemory = true;
  override readonly usesReviewWords = true;
  override readonly variesReplies = true;

  override partnerRole(): PartnerRole {
    return 'partner';
  }

  openingInstruction({ level, memories }: ModeContext): string {
    return (
      `Start the conversation now with a short, friendly greeting for a ${level} learner. ` +
      'Introduce yourself in one sentence and end with one easy question about ' +
      (memories?.length ? 'the thing listed that the learner told you before.' : 'their day.')
    );
  }
}
