import { Injectable } from '@nestjs/common';

import { llmErrorCode } from '../../llm/llm-error-code';
import { LlmError } from '../../llm/llm-provider';
import { MessageRepository } from '../../persistence/message.repository';
import { SessionRepository } from '../../persistence/session.repository';
import { toMessage } from '../../sessions/session-view';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Stores the reply (data-model.md Message.state): `complete` adds one to Session.turn_count; a
 * reply cut short by an abort (`CANCELLED`) or by a model failure (its LLM code) is kept as
 * `stopped` when it has any text, and counts no turn. Either way the stream gets `done`; after a
 * failure the error is rethrown so the stream then ends with `error`.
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
    const { failure } = context;
    const stopped = context.signal.aborted || failure !== undefined;
    if (context.signal.aborted && !content) return next();
    if (!content) throw new LlmError('unavailable', 'the model returned no text');
    context.partnerMessage = await this.messages.append(context.session.id, {
      author: 'partner',
      content,
      state: stopped ? 'stopped' : 'complete',
      errorCode: failure !== undefined ? llmErrorCode(failure) : stopped ? 'CANCELLED' : null,
    });
    if (!stopped) context.turnCount = await this.sessions.incrementTurnCount(context.session.id);
    context.emit.done(toMessage(context.partnerMessage), context.turnCount);
    if (failure !== undefined) throw failure;
    await next();
  }
}
