import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';

import type { ConversationConfig } from '../../config/env.schema';
import { MessageRepository } from '../../persistence/message.repository';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** FR-004: the last `LLM_HISTORY_TURNS` turns (learner + partner messages) as context. */
@Injectable()
export class LoadHistoryStep extends TurnStep {
  readonly name = 'load-history';

  constructor(
    private readonly messages: MessageRepository,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'LLM_HISTORY_TURNS'>,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const recent = await this.messages.recent(
      context.session.id,
      this.config.LLM_HISTORY_TURNS * 2,
    );
    context.history = recent
      .filter((message) => message.state !== 'failed' && message.content.length > 0)
      .map((message) => ({ role: message.author, text: message.content }));
    await next();
  }
}
