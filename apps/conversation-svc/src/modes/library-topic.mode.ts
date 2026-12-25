import { Injectable } from '@nestjs/common';

import type { ModeContext } from './conversation-mode.strategy';
import { RolePlayMode } from './role-play.mode';

/** A ready-made topic from the library (feature 005, US1): the partner opens the scene in role. */
@Injectable()
export class LibraryTopicMode extends RolePlayMode {
  readonly mode = 'topic' as const;
  override readonly topicKind = 'library';
  readonly promptParts = ['role-play', 'library-topic'] as const;

  openingInstruction({ level }: ModeContext): string {
    return (
      `Start the scene now, in your role, for a ${level} learner: set the scene in one or two ` +
      "short sentences and say or ask something that leads towards the learner's first goal. " +
      'Do not greet as an assistant and do not explain the exercise.'
    );
  }
}
