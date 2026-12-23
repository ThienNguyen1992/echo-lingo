import { Injectable } from '@nestjs/common';

import { FOLLOW_UP_MARK } from '../../llm/fake-tools';
import { LlmProvider } from '../../llm/llm-provider';
import { ConversationModeRegistry } from '../../modes/mode.registry';
import { PromptBuilder } from '../../prompts/prompt-builder';
import { PromptBundle } from '../../prompts/prompt-bundle';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * The follow-up question after a watched video (research R7): the usual instruction plus the card's
 * title, channel and description as quoted data, and one stand-in turn for the learner, since the
 * model needs something to answer. No tools are declared. The text goes out as `delta`s like any
 * reply; a failure before any text is thrown, after some text it is kept as a stopped reply.
 *
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * the middle step of a follow-up, between validating the card and marking it.
 */
@Injectable()
export class GenerateFollowUpStep extends TurnStep {
  readonly name = 'generate-follow-up';

  constructor(
    private readonly llm: LlmProvider,
    private readonly modes: ConversationModeRegistry,
    private readonly bundle: PromptBundle,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const { session, followUp } = context;
    if (!followUp) throw new Error('a follow-up needs its card');
    const systemInstruction = PromptBuilder.followUp(
      this.bundle,
      {
        mode: this.modes.get(session.mode),
        context: { level: session.cefrLevel, topic: session.topicSnapshot },
      },
      followUp,
    );
    const stream = this.llm.streamChat(
      {
        purpose: 'reply',
        systemInstruction,
        history: [
          ...context.history,
          { role: 'learner', text: `[The learner ${FOLLOW_UP_MARK}. Ask your one question now.]` },
        ],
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
      if (context.signal.aborted) return next();
      if (!context.replyText.trim()) throw error;
      context.failure = error;
    }
    await next();
  }
}
