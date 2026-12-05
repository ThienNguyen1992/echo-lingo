import { Injectable } from '@nestjs/common';

import { LlmProvider } from '../../llm/llm-provider';
import { ConversationModeRegistry } from '../../modes/mode.registry';
import { PromptBuilder } from '../../prompts/prompt-builder';
import { PromptBundle } from '../../prompts/prompt-bundle';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Asks the partner for its reply with the session's frozen level and the mode's instructions,
 * passing each piece of text on as a `delta`. A model failure is thrown (`LlmError`); an abort
 * ends the stream early and the next step stores what was written.
 */
@Injectable()
export class GenerateReplyStep extends TurnStep {
  readonly name = 'generate-reply';

  constructor(
    private readonly llm: LlmProvider,
    private readonly modes: ConversationModeRegistry,
    private readonly bundle: PromptBundle,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const { session } = context;
    const systemInstruction = PromptBuilder.standard(
      this.bundle,
      session.cefrLevel,
      this.modes.get(session.mode),
    );
    const stream = this.llm.streamChat(
      {
        purpose: 'reply',
        systemInstruction,
        history: [...context.history, { role: 'learner', text: context.input }],
      },
      context.signal,
    );
    for await (const event of stream) {
      if (event.type !== 'text' || context.signal.aborted) continue;
      context.replyText += event.text;
      context.emit.delta(event.text);
    }
    await next();
  }
}
