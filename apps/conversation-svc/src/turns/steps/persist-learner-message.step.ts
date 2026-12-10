import { Injectable } from '@nestjs/common';

import { MessageRepository } from '../../persistence/message.repository';
import { toMessage } from '../../sessions/session-view';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** Stores the learner message (with speech length and words for a spoken turn), then opens the stream with `accepted` (shown in every tab). */
@Injectable()
export class PersistLearnerMessageStep extends TurnStep {
  readonly name = 'persist-learner-message';

  constructor(private readonly messages: MessageRepository) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    context.learnerMessage = await this.messages.append(context.session.id, {
      author: 'learner',
      content: context.input,
      state: 'complete',
      // Spoken turn (feature 004): how long they spoke and the recognised words.
      ...(context.speechDurationMs !== undefined
        ? { audioDurationMs: context.speechDurationMs, words: context.words ?? null }
        : {}),
    });
    context.emit.accepted(toMessage(context.learnerMessage));
    await next();
  }
}
