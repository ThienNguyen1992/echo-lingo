import { Injectable } from '@nestjs/common';

import { LlmProvider } from '../../llm/llm-provider';
import { ConversationModeRegistry } from '../../modes/mode.registry';
import { PromptBuilder } from '../../prompts/prompt-builder';
import { PromptBundle } from '../../prompts/prompt-bundle';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Asks the partner for its reply with the session's frozen level and the mode's instructions,
 * passing each piece of text on as a `delta`. A failure before any text is thrown (the stream
 * ends with `error`); after some text it is kept in `context.failure` so the next step stores the
 * text as `stopped`. An abort ends the stream early the same way (FR-007, FR-008).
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
      { level: session.cefrLevel, topic: session.topicSnapshot, unusedWords: context.unusedWords },
    );
    const stream = this.llm.streamChat(
      {
        purpose: 'reply',
        systemInstruction,
        history: [...context.history, { role: 'learner', text: context.input }],
      },
      context.signal,
    );
    try {
      for await (const event of stream) {
        if (event.type !== 'text' || context.signal.aborted) continue;
        context.replyText += event.text;
        context.emit.delta(event.text);
      }
    } catch (error) {
      if (!context.replyText.trim()) throw error;
      context.failure = error;
    }
    await next();
  }
}
