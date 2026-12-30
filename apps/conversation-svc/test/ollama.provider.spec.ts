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

async function events(
  provider: OllamaProvider,
  signal = new AbortController().signal,
  request = REQUEST,
) {
  const all: LlmEvent[] = [];
  for await (const event of provider.streamChat(request, signal)) all.push(event);
  return all;
}

describe('OllamaProvider', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('streams text pieces, then done with usage; sends system, history and the limit', async () => {
    const { fetchFn, calls } = server(reply([piece('Great '), piece('to hear!'), finished()]));
    const all = await events(new OllamaProvider(OPTIONS, fetchFn));

    expect(all).toEqual([
      { type: 'text', text: 'Great ' },
      { type: 'text', text: 'to ' },
      { type: 'text', text: 'hear!' },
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

  /** Real replies of qwen2.5-echo, the last one a made-up case. */
  it.each([
    [
      "It's a big reward! It's so colorful and有序地摆放它们。",
      "It's a big reward! It's so colorful and…",
    ],
    ['I really love making越南菜，比如春卷。Do you like it?', 'I really love making…'],
    ['I like pho. 你呢？', 'I like pho. '],
  ])('ends a reply where it turns Chinese: %s', async (text, expected) => {
    for (const size of [1, 4, 100]) {
      const pieces = text.match(new RegExp(`.{1,${size}}`, 'gu')) ?? [];
      const { fetchFn, calls } = server(reply([...pieces.map(piece), finished()]));
      const all = await events(new OllamaProvider(OPTIONS, fetchFn));
      expect(all.map((event) => (event.type === 'text' ? event.text : '')).join('')).toBe(expected);
      expect(all.at(-1)).toMatchObject({ type: 'done' });
      expect(calls).toHaveLength(1);
    }
  });

  it('asks once more when a reply starts in Chinese, then fails', async () => {
    const answers = ['太好了。', 'I like it.', '太好了。', '太好了。'];
    const fetchFn = jest.fn<Promise<Response>, []>(() =>
      Promise.resolve(reply([piece(answers.shift() ?? ''), finished()])),
    );
    const provider = new OllamaProvider(OPTIONS, fetchFn);
    await expect(
      collectText(provider.streamChat(REQUEST, new AbortController().signal)),
    ).resolves.toBe('I like it.');
    await expect(events(provider)).rejects.toMatchObject({ kind: 'unavailable' });
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it('keeps Vietnamese and a reply without an end mark', async () => {
    const text = '"Bí mật" trong tiếng Anh là "secret". Can you keep a secret';
    const { fetchFn } = server(reply([piece(text), finished()]));
    const provider = new OllamaProvider(OPTIONS, fetchFn);
    await expect(
      collectText(provider.streamChat(REQUEST, new AbortController().signal)),
    ).resolves.toBe(text);
  });

  it('puts the note of a reply under the last learner turn', async () => {
    const { fetchFn, calls } = server(reply([piece('Hi'), finished()]));
    await events(new OllamaProvider(OPTIONS, fetchFn), undefined, {
      ...REQUEST,
      turnNote: '(A2, a story)',
    });
    expect((calls[0]?.body.messages as unknown[]).at(-1)).toEqual({
      role: 'user',
      content: 'I am fine.\n\n(A2, a story)',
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

  const TOOLS = [
    {
      name: 'show_image',
      description: 'Shows pictures.',
      parameters: { subjects: 'What to show' },
    },
  ];

  it('declares the tools and reports the first call before done', async () => {
    const called = (name: string) => ({ function: { name, arguments: { subjects: 'a beach' } } });
    const { fetchFn, calls } = server(
      reply([
        line({ message: { content: '', tool_calls: [called('show_image'), called('other')] } }),
        finished(),
      ]),
    );
    const all: LlmEvent[] = [];
    const provider = new OllamaProvider(OPTIONS, fetchFn);
    const request = { ...REQUEST, tools: TOOLS };
    for await (const e of provider.streamChat(request, new AbortController().signal)) all.push(e);

    expect(all).toMatchObject([
      { type: 'tool_call', call: { name: 'show_image', args: { subjects: 'a beach' } } },
      { type: 'done' },
    ]);
    expect(calls[0]?.body.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'show_image',
          description: 'Shows pictures.',
          parameters: {
            type: 'object',
            properties: { subjects: { type: 'string', description: 'What to show' } },
            required: ['subjects'],
          },
        },
      },
    ]);
  });

  it('hands the call and its result back after the learner turn', async () => {
    const { fetchFn, calls } = server(reply([piece('Look!'), finished()]));
    const call = { name: 'show_image', args: { subjects: 'a beach' }, raw: 'Sure! ' };
    await collectText(
      new OllamaProvider(OPTIONS, fetchFn).streamChat(
        { ...REQUEST, toolResult: { call, result: { status: 'ok' } } },
        new AbortController().signal,
      ),
    );
    expect((calls[0]?.body.messages as unknown[]).slice(-3)).toEqual([
      { role: 'assistant', content: 'Sure!' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [{ function: { name: 'show_image', arguments: { subjects: 'a beach' } } }],
      },
      { role: 'tool', content: '{"status":"ok"}', tool_name: 'show_image' },
    ]);
  });

  it('does not send pictures and tells the model it cannot see them', async () => {
    const { fetchFn, calls } = server(reply([piece('Hi'), finished()]));
    const pictures = [
      { label: 'Picture 1', mime: 'image/png' as const, data: new Uint8Array([1]) },
    ];
    await collectText(
      new OllamaProvider(OPTIONS, fetchFn).streamChat(
        { ...REQUEST, pictures },
        new AbortController().signal,
      ),
    );
    const [system] = calls[0]?.body.messages as { content: string }[];
    expect(system?.content).toContain('you cannot see them');
  });

  it('asks again without the tools when the model does not support them', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const bodies: Record<string, unknown>[] = [];
    const fetchFn: FetchLike = (_url, init) => {
      bodies.push(JSON.parse(init.body as string) as Record<string, unknown>);
      return Promise.resolve(
        bodies.length === 1 ? reply([], 400) : reply([piece('Hi'), finished()]),
      );
    };
    const text = await collectText(
      new OllamaProvider(OPTIONS, fetchFn).streamChat(
        { ...REQUEST, tools: TOOLS },
        new AbortController().signal,
      ),
    );
    expect(text).toBe('Hi');
    expect(bodies.map((body) => 'tools' in body)).toEqual([true, false]);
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
