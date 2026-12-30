import { Logger } from '@nestjs/common';

import { LlmError, LlmProvider } from './llm-provider';
import type { LlmEvent, LlmRequest } from './llm-provider';
import { StructuredLlm } from './structured-llm';
import type { StructuredRequest } from './structured-llm';

/** A refusal stays a refusal: another model must not become a way around the safety rules. */
const isRefusal = (error: unknown) => error instanceof LlmError && error.kind === 'blocked';

/**
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility): the
 * second model answers a request that the first one could not (free quota used up, outage), so the talk goes
 * on. Only before the first event: a learner never sees two halves of different replies.
 * shortcut: the first model is asked again every turn, one wasted call each; remember the quota's end when
 * that call gets slow.
 */
export class FallbackLlmProvider extends LlmProvider {
  private readonly logger = new Logger(FallbackLlmProvider.name);

  constructor(
    private readonly first: LlmProvider,
    private readonly second: LlmProvider,
  ) {
    super();
  }

  async *streamChat(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    let started = false;
    try {
      for await (const event of this.first.streamChat(request, signal)) {
        started = true;
        yield event;
      }
      return;
    } catch (error) {
      if (started || signal.aborted || isRefusal(error)) throw error;
      this.logger.warn(`${request.purpose}: ${reason(error)}, the second model answers`);
    }
    yield* this.second.streamChat(request, signal);
  }
}

/** The same for structured answers. Wrap it in TimedStructuredLlm, so both models share one time budget. */
export class FallbackStructuredLlm extends StructuredLlm {
  private readonly logger = new Logger(FallbackStructuredLlm.name);

  constructor(
    private readonly first: StructuredLlm,
    private readonly second: StructuredLlm,
  ) {
    super();
  }

  async generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown> {
    try {
      return await this.first.generateObject(request, signal);
    } catch (error) {
      if (signal.aborted || isRefusal(error)) throw error;
      this.logger.warn(`${request.purpose}: ${reason(error)}, the second model answers`);
      return this.second.generateObject(request, signal);
    }
  }
}

/** The error kind only: the text of an error can quote the learner's message. */
const reason = (error: unknown) => (error instanceof LlmError ? error.kind : 'failed');
