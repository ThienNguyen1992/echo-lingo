import { Injectable } from '@nestjs/common';

import { LlmError } from '../../llm/llm-provider';
import { MessageRepository } from '../../persistence/message.repository';
import { SessionRepository } from '../../persistence/session.repository';
import { toMessage } from '../../sessions/session-view';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Stores the reply: `complete` adds one to Session.turn_count and ends the stream with `done`;
 * a reply cut short by an abort is kept as `stopped` (CANCELLED) when it has any text
 * (data-model.md Message.state).
 */
@Injectable()
export class PersistPartnerMessageStep extends TurnStep {
  readonly name = 'persist-partner-message';

  constructor(
    private readonly messages: MessageRepository,
    private readonly sessions: SessionRepository,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const content = context.replyText.trim();
    const stopped = context.signal.aborted;
    if (stopped && !content) return next();
    if (!content) throw new LlmError('unavailable', 'the model returned no text');
    context.partnerMessage = await this.messages.append(context.session.id, {
      author: 'partner',
      content,
      state: stopped ? 'stopped' : 'complete',
      errorCode: stopped ? 'CANCELLED' : null,
    });
    if (!stopped) context.turnCount = await this.sessions.incrementTurnCount(context.session.id);
    context.emit.done(toMessage(context.partnerMessage), context.turnCount);
    await next();
  }
}
