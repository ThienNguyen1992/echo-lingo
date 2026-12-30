import { AiActivity } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import { AiActivityLog } from '../src/llm/ai-activity.log';
import { collectText, LlmError, LlmProvider } from '../src/llm/llm-provider';
import type { LlmEvent, LlmRequest } from '../src/llm/llm-provider';
import { createLlmProvider, createStructuredLlm } from '../src/llm/llm.module';
import { MonitoredLlmProvider } from '../src/llm/monitored-llm';
import { DEFAULT_RESILIENCE, ResilientLlmProvider } from '../src/llm/resilient-llm.provider';

const REQUEST: LlmRequest = {
  purpose: 'reply',
  systemInstruction: 'S',
  history: [{ role: 'learner', text: 'Hi' }],
};
const TEXT: LlmEvent = { type: 'text', text: 'My secret answer' };
const DONE: LlmEvent = { type: 'done', finishReason: 'stop' };
const live = () => new AbortController().signal;

class Scripted extends LlmProvider {
  constructor(private readonly script: (signal: AbortSignal) => AsyncIterable<LlmEvent>) {
    super();
  }
  streamChat(_request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    return this.script(signal);
  }
}

function watched(script: (signal: AbortSignal) => AsyncIterable<LlmEvent>) {
  const log = new AiActivityLog();
  const inner = new Scripted(script);
  const llm = new MonitoredLlmProvider(inner, { model: 'm', fallback: false }, log);
  return { llm, outcomes: () => log.report().calls.map((call) => call.outcome), log };
}

/** Waits like a model that never answers, and ends quietly when aborted (the contract of the port). */
async function* silent(signal: AbortSignal): AsyncGenerator<LlmEvent> {
  await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()));
  yield* [];
}

describe('MonitoredLlmProvider', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('writes one call without its text', async () => {
    const { llm, log } = watched(async function* () {
      yield await Promise.resolve(TEXT);
      yield DONE;
    });
    await collectText(llm.streamChat(REQUEST, live()));
    const report = AiActivity.parse(log.report());
    expect(report.calls).toMatchObject([
      { purpose: 'reply', model: 'm', fallback: false, outcome: 'ok' },
    ]);
    expect(JSON.stringify(report)).not.toContain('secret');
  });

  it('says why a call failed', async () => {
    // eslint-disable-next-line require-yield
    const { llm, outcomes } = watched(async function* () {
      await Promise.resolve();
      throw new LlmError('rate_limited', 'quota');
    });
    await expect(collectText(llm.streamChat(REQUEST, live()))).rejects.toThrow('quota');
    expect(outcomes()).toEqual(['rate_limited']);
  });

  it('counts a Stop in the middle of a reply, although nobody reads the stream to its end', async () => {
    const { llm, outcomes } = watched(async function* () {
      for (;;) yield await Promise.resolve(TEXT);
    });
    const stop = new AbortController();
    const stream = new ResilientLlmProvider(llm).streamChat(REQUEST, stop.signal);
    for await (const event of stream) if (event.type === 'text') stop.abort();
    expect(outcomes()).toEqual(['stopped']);
  });

  it('counts every attempt that ran out of time', async () => {
    const { llm, outcomes } = watched(silent);
    const options = { ...DEFAULT_RESILIENCE, firstChunkTimeoutMs: 20, retries: 1, backoffMs: [1] };
    const reply = collectText(new ResilientLlmProvider(llm, options).streamChat(REQUEST, live()));
    await expect(reply).rejects.toMatchObject({ kind: 'unavailable' });
    expect(outcomes()).toEqual(['timeout', 'timeout']);
  });
});

describe('AiActivityLog', () => {
  it('keeps the last 500 calls, newest first', () => {
    const log = new AiActivityLog();
    const call = { purpose: 'reply', model: 'm', fallback: false, outcome: 'ok', ms: 1 } as const;
    for (let i = 0; i < 501; i += 1) log.add({ ...call, at: new Date(i).toISOString() });
    const { calls } = log.report();
    expect([calls.length, calls[0]?.at]).toEqual([500, new Date(500).toISOString()]);
  });

  it('shows that the second model answered when Gemini said 429', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const target = url instanceof Request ? url.url : String(url);
      return Promise.resolve(
        target.startsWith('http://localhost:11434/')
          ? new Response(JSON.stringify({ message: { content: '{"ok":true}' }, done: true }))
          : new Response('{"error":{"code":429,"message":"quota"}}', { status: 429 }),
      );
    });
    const config = {
      LLM_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'test',
      LLM_MODEL_CHAT: 'gemini-test',
      LLM_FALLBACK_MODEL: 'qwen-test',
      LLM_MAX_OUTPUT_TOKENS: 256,
      TOPIC_GENERATION_TIMEOUT_MS: 5_000,
    } as const;
    const log = new AiActivityLog();
    await collectText(createLlmProvider(config, log).streamChat(REQUEST, live()));
    await createStructuredLlm(config, log).generateObject(
      { purpose: 'reply_hint', systemInstruction: 'S', input: '', jsonSchema: {} },
      live(),
    );
    const calls = log.report().calls.map((call) => Object.values({ ...call, at: '', ms: 0 }));
    expect(calls).toEqual([
      ['', 'qwen-test', true, 'reply_hint', 'ok', 0],
      ['', 'gemini-test', false, 'reply_hint', 'rate_limited', 0],
      ['', 'qwen-test', true, 'reply', 'ok', 0],
      ['', 'gemini-test', false, 'reply', 'rate_limited', 0],
    ]);
    jest.restoreAllMocks();
  });
});
