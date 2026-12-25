import { Logger } from '@nestjs/common';

import { collectText, LlmError } from '../src/llm/llm-provider';
import type { LlmEvent, LlmRequest } from '../src/llm/llm-provider';
import { OllamaProvider, toMessages } from '../src/llm/ollama.provider';
import type { FetchLike } from '../src/llm/ollama.provider';

// The Ollama adapter, with `fetch` replaced.

const REQUEST: LlmRequest = {
  purpose: 'reply',
  systemInstruction: 'You are Sam.',
  history: [
    { role: 'partner', text: 'Hi! How are you?' },
    { role: 'learner', text: 'I am fine.' },
  ],
};

const OPTIONS = { baseUrl: 'http://ollama.test:11434', model: 'qwen2.5:7b', maxOutputTokens: 256 };

const line = (value: object) => `${JSON.stringify(value)}\n`;
const piece = (content: string) => line({ message: { role: 'assistant', content }, done: false });
const finished = (reason = 'stop') =>
  line({ done: true, done_reason: reason, prompt_eval_count: 90, eval_count: 12 });

/** A response whose body arrives in the given network reads. */
function reply(reads: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const read of reads) controller.enqueue(encoder.encode(read));
      controller.close();
    },
  });
  return new Response(body, { status });
}

function server(answer: Response | Error) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fetchFn: FetchLike = (url, init) => {
    calls.push({ url, body: JSON.parse(init.body as string) as Record<string, unknown> });
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
  return { fetchFn, calls };
}

async function events(provider: OllamaProvider, signal = new AbortController().signal) {
  const all: LlmEvent[] = [];
  for await (const event of provider.streamChat(REQUEST, signal)) all.push(event);
  return all;
}

describe('OllamaProvider', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('streams text pieces, then done with usage; sends system, history and the limit', async () => {
    const { fetchFn, calls } = server(reply([piece('Great '), piece('to hear!'), finished()]));
    const all = await events(new OllamaProvider(OPTIONS, fetchFn));

    expect(all).toEqual([
      { type: 'text', text: 'Great ' },
      { type: 'text', text: 'to hear!' },
      { type: 'done', finishReason: 'stop', usage: { promptTokens: 90, outputTokens: 12 } },
    ]);
    expect(calls[0]?.url).toBe('http://ollama.test:11434/api/chat');
    expect(calls[0]?.body).toEqual({
      model: 'qwen2.5:7b',
      stream: true,
      messages: [
        { role: 'system', content: 'You are Sam.' },
        { role: 'assistant', content: 'Hi! How are you?' },
        { role: 'user', content: 'I am fine.' },
      ],
      options: { num_predict: 256 },
    });
  });

  it('joins a line that is split across network reads', async () => {
    const whole = piece('Hello there') + finished();
    const { fetchFn } = server(reply([whole.slice(0, 20), whole.slice(20, 55), whole.slice(55)]));
    expect(
      await collectText(
        new OllamaProvider(OPTIONS, fetchFn).streamChat(REQUEST, new AbortController().signal),
      ),
    ).toBe('Hello there');
  });

  it('reports max_tokens when the model stopped at the limit', async () => {
    const { fetchFn } = server(reply([piece('Long'), finished('length')]));
    const all = await events(new OllamaProvider(OPTIONS, fetchFn));
    expect(all.at(-1)).toMatchObject({ type: 'done', finishReason: 'max_tokens' });
  });

  it('opens with the mode instruction as the first user turn', async () => {
    const { fetchFn, calls } = server(reply([piece('Hi!'), finished()]));
    const provider = new OllamaProvider(OPTIONS, fetchFn);
    const opener: LlmRequest = {
      purpose: 'opener',
      systemInstruction: 'S',
      history: [],
      instruction: 'Say hi.',
    };
    await collectText(provider.streamChat(opener, new AbortController().signal));
    expect(calls[0]?.body.messages).toEqual([
      { role: 'system', content: 'S' },
      { role: 'user', content: 'Say hi.' },
    ]);
  });

  it('ends quietly when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const { fetchFn } = server(new Error('aborted'));
    expect(await events(new OllamaProvider(OPTIONS, fetchFn), controller.signal)).toEqual([]);
  });

  it.each([
    [500, 'unavailable', true],
    [429, 'rate_limited', true],
    [404, 'unavailable', false],
  ])('maps HTTP %i to %s (transient: %s)', async (status, kind, transient) => {
    const { fetchFn } = server(reply([], status));
    const error = await events(new OllamaProvider(OPTIONS, fetchFn)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error).toMatchObject({ kind });
    expect((error as LlmError).transient).toBe(transient);
  });

  it('treats a server that is not running as a transient outage', async () => {
    const { fetchFn } = server(new TypeError('fetch failed'));
    const error = await events(new OllamaProvider(OPTIONS, fetchFn)).catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: 'unavailable' });
    expect((error as LlmError).transient).toBe(true);
  });

  it('fails when the stream carries an error line', async () => {
    const { fetchFn } = server(reply([line({ error: 'model not found' })]));
    const error = await events(new OllamaProvider(OPTIONS, fetchFn)).catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: 'unavailable' });
  });
});

describe('toMessages', () => {
  it('puts the system instruction first and maps the roles', () => {
    expect(toMessages('S', [{ role: 'learner', text: 'a' }])).toEqual([
      { role: 'system', content: 'S' },
      { role: 'user', content: 'a' },
    ]);
  });
});
