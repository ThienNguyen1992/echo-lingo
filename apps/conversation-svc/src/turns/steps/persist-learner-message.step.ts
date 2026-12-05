import { Injectable } from '@nestjs/common';

import { MessageRepository } from '../../persistence/message.repository';
import { toMessage } from '../../sessions/session-view';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** Stores the learner message, then opens the stream with `accepted` (shown in every tab). */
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
    });
    context.emit.accepted(toMessage(context.learnerMessage));
    await next();
  }
}
