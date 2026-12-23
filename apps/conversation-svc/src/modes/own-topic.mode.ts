import { Injectable } from '@nestjs/common';

import type { ModeContext } from './conversation-mode.strategy';
import { RolePlayMode } from './role-play.mode';

/**
 * A topic written by the learner (`mode = 'custom'`, feature 005, US3, T056):
 * shares the Template Method scenario block and unused-word hint from `RolePlayMode` and opens
 * the scene in role as a grounded fictional person.
 */
@Injectable()
export class OwnTopicMode extends RolePlayMode {
  readonly mode = 'custom' as const;
  override readonly topicKind = 'own';
  readonly promptParts = ['role-play', 'own-topic'] as const;

  openingInstruction({ level }: ModeContext): string {
    return (
      `Start the scene now, in your role, for a ${level} learner: make it feel real by playing a ` +
      'specific fictional person, set the scene in one or two short sentences, and say or ask ' +
      "something that leads towards the learner's first goal. Do not greet as an assistant and " +
      'do not explain the exercise.'
    );
  }
}
