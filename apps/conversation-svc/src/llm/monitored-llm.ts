import type { AiCall, AiOutcome } from '@echo-lingo/contracts';

import type { AiActivityLog } from './ai-activity.log';
import { LlmError, LlmProvider } from './llm-provider';
import type { LlmEvent, LlmRequest } from './llm-provider';
import { StructuredLlm } from './structured-llm';
import type { StructuredRequest } from './structured-llm';

/** The model behind a decorated adapter. */
export type WatchedModel = Pick<AiCall, 'model' | 'fallback'>;

/** Follows one call until its first end; an abort also ends it, because nobody reads the stream any more. */
class Watch {
  private readonly at = new Date().toISOString();
  private readonly startedAt = performance.now();
  private ms?: number;
  private ended = false;
  private readonly onAbort = () => {
    const { name } = (this.signal.reason ?? {}) as { name?: string };
    this.end(name === 'TimeoutError' ? 'timeout' : 'stopped');
  };

  constructor(
    private readonly log: AiActivityLog,
    private readonly call: WatchedModel & Pick<AiCall, 'purpose'>,
    private readonly signal: AbortSignal,
  ) {
    signal.addEventListener('abort', this.onAbort, { once: true });
  }

  answered(): void {
    this.ms ??= Math.round(performance.now() - this.startedAt);
  }

  end(outcome: AiOutcome): void {
    if (this.ended) return;
    this.ended = true;
    this.signal.removeEventListener('abort', this.onAbort);
    this.answered();
    this.log.add({ at: this.at, ...this.call, outcome, ms: this.ms ?? 0 });
  }

  fail(error: unknown): void {
    this.end(error instanceof LlmError ? error.kind : 'unavailable');
  }
}

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): writes every call of a chat model
 * into the activity log. It sits right on the adapter, so each retry counts, as it does for the free quota.
 */
export class MonitoredLlmProvider extends LlmProvider {
  constructor(
    private readonly inner: LlmProvider,
    private readonly model: WatchedModel,
    private readonly log: AiActivityLog,
  ) {
    super();
  }

  async *streamChat(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    const watch = new Watch(this.log, { ...this.model, purpose: request.purpose }, signal);
    try {
      for await (const event of this.inner.streamChat(request, signal)) {
        // The reader may leave after a tool call or `done`: the model has finished by then.
        if (event.type === 'text') watch.answered();
        else watch.end('ok');
        yield event;
      }
      watch.end('ok');
    } catch (error) {
      watch.fail(error);
      throw error;
    }
  }
}

/** The same for a model that answers with JSON. */
export class MonitoredStructuredLlm extends StructuredLlm {
  constructor(
    private readonly inner: StructuredLlm,
    private readonly model: WatchedModel,
    private readonly log: AiActivityLog,
  ) {
    super();
  }

  async generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown> {
    const watch = new Watch(this.log, { ...this.model, purpose: request.purpose }, signal);
    try {
      const answer = await this.inner.generateObject(request, signal);
      watch.end('ok');
      return answer;
    } catch (error) {
      watch.fail(error);
      throw error;
    }
  }
}
