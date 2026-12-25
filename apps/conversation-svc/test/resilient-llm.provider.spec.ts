import { collectText, LlmError, LlmProvider } from '../src/llm/llm-provider';
import type { LlmEvent, LlmRequest } from '../src/llm/llm-provider';
import { ResilientLlmProvider } from '../src/llm/resilient-llm.provider';
import type { ResilienceOptions } from '../src/llm/resilient-llm.provider';

// T044 (feature 003, US2): timeouts, retries and the circuit breaker around the model.

const REQUEST: LlmRequest = { purpose: 'reply', systemInstruction: 's', history: [] };
const FAST: ResilienceOptions = {
  firstChunkTimeoutMs: 50,
  retries: 2,
  backoffMs: [1, 2],
  maxRetryAfterMs: 5_000,
  breakerFailures: 5,
  breakerResetMs: 60_000,
};

type Script = (signal: AbortSignal) => AsyncIterable<LlmEvent>;

/** A provider that plays one script per call, in order (the last one repeats). */
class ScriptedProvider extends LlmProvider {
  calls = 0;
  constructor(private readonly scripts: Script[]) {
    super();
  }
  streamChat(_request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    const script = this.scripts[Math.min(this.calls, this.scripts.length - 1)] as Script;
    this.calls += 1;
    return script(signal);
  }
}

const fails = (error: LlmError): Script =>
  // eslint-disable-next-line require-yield
  async function* () {
    throw error;
  };

const answers = (...pieces: string[]): Script =>
  async function* () {
    for (const text of pieces) yield { type: 'text', text };
    yield { type: 'done', finishReason: 'stop' };
  };

const unavailable = () => new LlmError('unavailable', 'down', { transient: true });
const signal = () => new AbortController().signal;

describe('ResilientLlmProvider', () => {
  it('retries a transient failure before the first chunk, up to 2 times', async () => {
    const inner = new ScriptedProvider([fails(unavailable()), fails(unavailable()), answers('ok')]);
    const provider = new ResilientLlmProvider(inner, FAST);
    await expect(collectText(provider.streamChat(REQUEST, signal()))).resolves.toBe('ok');
    expect(inner.calls).toBe(3);
  });

  it('gives up after the retries and never retries a refusal', async () => {
    const down = new ScriptedProvider([fails(unavailable())]);
    await expect(
      collectText(new ResilientLlmProvider(down, FAST).streamChat(REQUEST, signal())),
    ).rejects.toMatchObject({ kind: 'unavailable' });
    expect(down.calls).toBe(3);

    const blocked = new ScriptedProvider([fails(new LlmError('blocked', 'no'))]);
    await expect(
      collectText(new ResilientLlmProvider(blocked, FAST).streamChat(REQUEST, signal())),
    ).rejects.toMatchObject({ kind: 'blocked' });
    expect(blocked.calls).toBe(1);
  });

  it('does not retry once text was sent', async () => {
    const inner = new ScriptedProvider([
      async function* () {
        yield { type: 'text', text: 'Hel' };
        throw unavailable();
      },
    ]);
    const seen: string[] = [];
    const failure = await (async () => {
      for await (const event of new ResilientLlmProvider(inner, FAST).streamChat(
        REQUEST,
        signal(),
      )) {
        if (event.type === 'text') seen.push(event.text);
      }
    })().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(LlmError);
    expect(seen).toEqual(['Hel']);
    expect(inner.calls).toBe(1);
  });

  it('waits for a retry-after up to 5 s, and gives up at once when it is longer', async () => {
    const short = new ScriptedProvider([
      fails(new LlmError('rate_limited', 'busy', { transient: true, retryAfterMs: 20 })),
      answers('ok'),
    ]);
    const started = Date.now();
    await expect(
      collectText(new ResilientLlmProvider(short, FAST).streamChat(REQUEST, signal())),
    ).resolves.toBe('ok');
    expect(Date.now() - started).toBeGreaterThanOrEqual(15);

    const long = new ScriptedProvider([
      fails(new LlmError('rate_limited', 'busy', { transient: true, retryAfterMs: 6_000 })),
    ]);
    await expect(
      collectText(new ResilientLlmProvider(long, FAST).streamChat(REQUEST, signal())),
    ).rejects.toMatchObject({ kind: 'rate_limited' });
    expect(long.calls).toBe(1);
  });

  it('treats no first chunk within the timeout as a failure and retries', async () => {
    const inner = new ScriptedProvider([
      async function* (abort: AbortSignal) {
        await new Promise((resolve) => abort.addEventListener('abort', resolve));
        yield { type: 'text', text: 'too late' };
      },
      answers('ok'),
    ]);
    await expect(
      collectText(new ResilientLlmProvider(inner, FAST).streamChat(REQUEST, signal())),
    ).resolves.toBe('ok');
    expect(inner.calls).toBe(2);
  });

  it('opens the breaker after 5 failed calls and then fails fast without calling the model', async () => {
    const inner = new ScriptedProvider([fails(new LlmError('unavailable', 'down'))]);
    const provider = new ResilientLlmProvider(inner, FAST);
    for (let i = 0; i < 5; i++) {
      await expect(collectText(provider.streamChat(REQUEST, signal()))).rejects.toBeInstanceOf(
        LlmError,
      );
    }
    expect(provider.breakerOpen).toBe(true);
    const calls = inner.calls;
    const started = Date.now();
    await expect(collectText(provider.streamChat(REQUEST, signal()))).rejects.toMatchObject({
      kind: 'unavailable',
    });
    expect(inner.calls).toBe(calls);
    expect(Date.now() - started).toBeLessThan(50);
  });

  it('ends quietly when the caller aborts', async () => {
    const controller = new AbortController();
    const inner = new ScriptedProvider([
      async function* (abort: AbortSignal) {
        yield { type: 'text', text: 'a' };
        if (!abort.aborted)
          await new Promise((resolve) => abort.addEventListener('abort', resolve));
        yield { type: 'text', text: 'after the stop' };
      },
    ]);
    const seen: LlmEvent[] = [];
    for await (const event of new ResilientLlmProvider(inner, FAST).streamChat(
      REQUEST,
      controller.signal,
    )) {
      seen.push(event);
      controller.abort();
    }
    expect(seen).toEqual([{ type: 'text', text: 'a' }]);
  });
});
