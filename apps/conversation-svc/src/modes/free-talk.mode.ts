import { Injectable } from '@nestjs/common';

import { ConversationModeStrategy } from './conversation-mode.strategy';
import type { ModeContext } from './conversation-mode.strategy';

/** Free talk (US1): no fixed topic; the partner greets the learner and asks about their day. */
@Injectable()
export class FreeTalkMode extends ConversationModeStrategy {
  readonly mode = 'free' as const;
  readonly promptParts = ['free-talk'] as const;

  openingInstruction({ level }: ModeContext): string {
    return (
      `Start the conversation now with a short, friendly greeting for a ${level} learner. ` +
      'Introduce yourself in one sentence and end with one easy question about their day.'
    );
  }
}
