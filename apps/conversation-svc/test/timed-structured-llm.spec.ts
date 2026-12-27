import { setTimeout as sleep } from 'node:timers/promises';

import { LlmError } from '../src/llm/llm-provider';
import { StructuredLlm } from '../src/llm/structured-llm';
import type { StructuredRequest } from '../src/llm/structured-llm';
import { TimedStructuredLlm } from '../src/llm/timed-structured.llm';
import type { TimedOptions } from '../src/llm/timed-structured.llm';

// T015 (feature 005): the time budget, retry and circuit breaker around any StructuredLlm.

const REQUEST: StructuredRequest = {
  purpose: 'topic_draft',
  systemInstruction: 'rules',
  input: 'text',
  jsonSchema: {},
};
const OPTIONS: TimedOptions = {
  budgetMs: 300,
  retries: 1,
  backoffMs: 10,
  breakerFailures: 3,
  breakerResetMs: 60_000,
};

/** Answers with each scripted step in turn: a value, an error, or a delay before a value. */
class ScriptedLlm extends StructuredLlm {
  calls = 0;
  constructor(private readonly steps: (unknown | Error | { delayMs: number })[]) {
    super();
  }

  async generateObject(): Promise<unknown> {
    const step = this.steps[Math.min(this.calls, this.steps.length - 1)];
    this.calls += 1;
    if (step instanceof Error) throw step;
    if (step && typeof step === 'object' && 'delayMs' in step) {
      await sleep(Number(step.delayMs), undefined, { ref: false });
      return { late: true };
    }
    return step;
  }
}

const transient = () => new LlmError('unavailable', 'down', { transient: true });
const run = (inner: StructuredLlm, options = OPTIONS, signal = new AbortController().signal) =>
  new TimedStructuredLlm(inner, options).generateObject(REQUEST, signal);

describe('TimedStructuredLlm', () => {
  it('passes the answer through', async () => {
    await expect(run(new ScriptedLlm([{ ok: true }]))).resolves.toEqual({ ok: true });
  });

  it('lets a request that runs in the background take longer than the usual budget', async () => {
    const timed = new TimedStructuredLlm(new ScriptedLlm([{ delayMs: 100 }]), {
      ...OPTIONS,
      budgetMs: 20,
    });
    const { signal } = new AbortController();
    await expect(timed.generateObject(REQUEST, signal)).rejects.toMatchObject({ transient: true });
    await expect(timed.generateObject({ ...REQUEST, budgetMs: 2000 }, signal)).resolves.toEqual({
      late: true,
    });
  });

  it('retries one transient failure inside the budget', async () => {
    const inner = new ScriptedLlm([transient(), { ok: true }]);
    await expect(run(inner)).resolves.toEqual({ ok: true });
    expect(inner.calls).toBe(2);
  });

  it('gives up after the retries, and never retries a refusal or a lasting failure', async () => {
    const down = new ScriptedLlm([transient()]);
    await expect(run(down)).rejects.toMatchObject({ kind: 'unavailable' });
    expect(down.calls).toBe(2);

    const blocked = new ScriptedLlm([new LlmError('blocked', 'refused')]);
    await expect(run(blocked)).rejects.toMatchObject({ kind: 'blocked' });
    expect(blocked.calls).toBe(1);

    const lasting = new ScriptedLlm([new LlmError('unavailable', 'bad answer')]);
    await expect(run(lasting)).rejects.toMatchObject({ kind: 'unavailable' });
    expect(lasting.calls).toBe(1);
  });

  it('stops at the budget, also when the adapter ignores the signal (FR-019)', async () => {
    const started = Date.now();
    const error = await run(new ScriptedLlm([{ delayMs: 2_000 }])).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error).toMatchObject({ kind: 'unavailable' });
    expect((error as Error).message).toContain('300 ms');
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('an unknown error is a transient outage', async () => {
    const inner = new ScriptedLlm([new Error('socket hang up'), { ok: 1 }]);
    await expect(run(inner)).resolves.toEqual({ ok: 1 });
  });

  it('opens the breaker after repeated failures and then fails fast', async () => {
    const inner = new ScriptedLlm([new LlmError('unavailable', 'down')]);
    const timed = new TimedStructuredLlm(inner, OPTIONS);
    for (let i = 0; i < 3; i += 1) {
      await expect(timed.generateObject(REQUEST, new AbortController().signal)).rejects.toThrow();
    }
    expect(timed.breakerOpen).toBe(true);
    const callsBefore = inner.calls;
    await expect(timed.generateObject(REQUEST, new AbortController().signal)).rejects.toThrow(
      /circuit open/,
    );
    expect(inner.calls).toBe(callsBefore);
  });

  it('refusals do not open the breaker', async () => {
    const timed = new TimedStructuredLlm(new ScriptedLlm([new LlmError('blocked', 'no')]), OPTIONS);
    for (let i = 0; i < 5; i += 1) {
      await expect(timed.generateObject(REQUEST, new AbortController().signal)).rejects.toThrow();
    }
    expect(timed.breakerOpen).toBe(false);
  });
});
