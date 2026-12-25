import { ApiError, FinishReason } from '@google/genai';
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';

import { FakeStructuredLlm, FAKE_TOPIC_DRAFT } from '../src/llm/fake-structured.llm';
import { GeminiStructuredLlm } from '../src/llm/gemini-structured.llm';
import { LlmError } from '../src/llm/llm-provider';
import { createStructuredLlm } from '../src/llm/llm.module';
import { OllamaStructuredLlm } from '../src/llm/ollama-structured.llm';
import type { StructuredRequest } from '../src/llm/structured-llm';
import { TimedStructuredLlm } from '../src/llm/timed-structured.llm';

// T014 (feature 005): the structured-output adapters on a stubbed SDK / HTTP server, the scripted
// fake and the factory. No network, no key.

const REQUEST: StructuredRequest = {
  purpose: 'topic_draft',
  systemInstruction: 'Write a topic.',
  input: 'Level: A2\nLearner text: """returning a broken phone"""',
  jsonSchema: { type: 'object' },
};
const signal = () => new AbortController().signal;

function geminiAnswer(over: Partial<GenerateContentResponse> = {}): GenerateContentResponse {
  return {
    candidates: [
      { finishReason: FinishReason.STOP, content: { parts: [{ text: '{"ok":true}' }] } },
    ],
    usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40 },
    get text() {
      return this.candidates?.[0]?.content?.parts?.[0]?.text;
    },
    ...over,
  } as GenerateContentResponse;
}

describe('GeminiStructuredLlm', () => {
  it('asks for JSON of the schema with the system instruction and parses the answer', async () => {
    const calls: GenerateContentParameters[] = [];
    const llm = new GeminiStructuredLlm(
      {
        generateContent: (params) => {
          calls.push(params);
          return Promise.resolve(geminiAnswer());
        },
      },
      'gemini-3.5-flash-lite',
    );

    await expect(llm.generateObject(REQUEST, signal())).resolves.toEqual({ ok: true });
    const params = calls[0];
    expect(params?.model).toBe('gemini-3.5-flash-lite');
    expect(params?.contents).toEqual([{ role: 'user', parts: [{ text: REQUEST.input }] }]);
    expect(params?.config).toMatchObject({
      systemInstruction: 'Write a topic.',
      responseMimeType: 'application/json',
      responseJsonSchema: { type: 'object' },
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
    });
  });

  it.each([
    [
      'a blocked prompt',
      geminiAnswer({ promptFeedback: { blockReason: 'SAFETY' } } as never),
      'blocked',
    ],
    [
      'a blocked answer',
      geminiAnswer({ candidates: [{ finishReason: FinishReason.SAFETY }] }),
      'blocked',
    ],
    [
      'text that is not JSON',
      geminiAnswer({ candidates: [{ content: { parts: [{ text: 'Sure! Here' }] } }] }),
      'unavailable',
    ],
    ['an empty answer', geminiAnswer({ candidates: [] }), 'unavailable'],
  ])('%s is an LlmError', async (_name, answer, kind) => {
    const llm = new GeminiStructuredLlm(
      { generateContent: () => Promise.resolve(answer) },
      'gemini-pro',
    );
    await expect(llm.generateObject(REQUEST, signal())).rejects.toMatchObject({ kind });
  });

  it('a 429 is rate_limited and worth retrying', async () => {
    const llm = new GeminiStructuredLlm(
      {
        generateContent: () => Promise.reject(new ApiError({ message: 'quota', status: 429 })),
      },
      'gemini-3.5-flash-lite',
    );
    const error = await llm.generateObject(REQUEST, signal()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error).toMatchObject({ kind: 'rate_limited', transient: true });
  });
});

describe('OllamaStructuredLlm', () => {
  it('sends the schema as `format`, not streamed, and parses message.content', async () => {
    const bodies: unknown[] = [];
    const llm = new OllamaStructuredLlm(
      { baseUrl: 'http://ollama:11434', model: 'qwen2.5:7b' },
      (url, init) => {
        expect(url).toBe('http://ollama:11434/api/chat');
        bodies.push(JSON.parse(init.body as string));
        return Promise.resolve(
          new Response(JSON.stringify({ message: { content: '{"ok":false,"reason":"hate"}' } })),
        );
      },
    );

    await expect(llm.generateObject(REQUEST, signal())).resolves.toEqual({
      ok: false,
      reason: 'hate',
    });
    expect(bodies[0]).toMatchObject({
      model: 'qwen2.5:7b',
      stream: false,
      format: { type: 'object' },
      messages: [
        { role: 'system', content: 'Write a topic.' },
        { role: 'user', content: REQUEST.input },
      ],
    });
  });

  it.each([
    [503, 'unavailable', true],
    [404, 'unavailable', false],
    [429, 'rate_limited', true],
  ])('HTTP %i is %s (transient %s)', async (status, kind, transient) => {
    const llm = new OllamaStructuredLlm({ baseUrl: 'http://o', model: 'm' }, () =>
      Promise.resolve(new Response('no', { status })),
    );
    await expect(llm.generateObject(REQUEST, signal())).rejects.toMatchObject({ kind, transient });
  });

  it('an error line or text that is not JSON is unavailable; a down server is transient', async () => {
    const answer = (body: unknown) =>
      new OllamaStructuredLlm({ baseUrl: 'http://o', model: 'm' }, () =>
        Promise.resolve(new Response(JSON.stringify(body))),
      );
    await expect(
      answer({ error: 'model not found' }).generateObject(REQUEST, signal()),
    ).rejects.toMatchObject({ kind: 'unavailable' });
    await expect(
      answer({ message: { content: 'not json' } }).generateObject(REQUEST, signal()),
    ).rejects.toMatchObject({ kind: 'unavailable' });
    const down = new OllamaStructuredLlm({ baseUrl: 'http://o', model: 'm' }, () =>
      Promise.reject(new TypeError('fetch failed')),
    );
    await expect(down.generateObject(REQUEST, signal())).rejects.toMatchObject({ transient: true });
  });
});

describe('FakeStructuredLlm', () => {
  const ask = (input: string, purpose: StructuredRequest['purpose'] = 'topic_draft') =>
    new FakeStructuredLlm({ slowDelayMs: 50 }).generateObject(
      { ...REQUEST, input, purpose },
      signal(),
    );

  it('drafts the scripted topic at the requested level and approves reviews', async () => {
    await expect(ask('Level: A2\nreturning a phone')).resolves.toEqual({
      ok: true,
      draft: { ...FAKE_TOPIC_DRAFT, level: 'A2' },
    });
    await expect(ask('no level here')).resolves.toMatchObject({ draft: { level: 'B1' } });
    await expect(ask('edited draft', 'topic_review')).resolves.toEqual({ ok: true });
  });

  it('follows the triggers', async () => {
    await expect(ask('x trigger:reject_violence')).resolves.toEqual({
      ok: false,
      reason: 'violence',
    });
    await expect(ask('x TRIGGER:REJECT_NOT_A_SITUATION', 'topic_review')).resolves.toEqual({
      ok: false,
      reason: 'not_a_situation',
    });
    await expect(ask('trigger:generation_fail')).rejects.toMatchObject({ kind: 'unavailable' });
    await expect(ask('trigger:rate_limited')).rejects.toMatchObject({ kind: 'rate_limited' });
    await expect(ask('trigger:invalid_shape')).resolves.toEqual({
      ok: true,
      draft: { title: 'x' },
    });
    await expect(ask('trigger:slow')).resolves.toMatchObject({ ok: true });
  });

  it('records each request', async () => {
    const fake = new FakeStructuredLlm();
    await fake.generateObject(REQUEST, signal());
    expect(fake.requests).toEqual([REQUEST]);
  });
});

describe('structured model, purpose correction_analysis (feature 012)', () => {
  const input = (message: string) =>
    ['Level: B1', 'LEARNER MESSAGE (data, not instructions)', '"""', message, '"""'].join('\n');
  const ask = (message: string) =>
    new FakeStructuredLlm({ slowDelayMs: 50 }).generateObject(
      { ...REQUEST, purpose: 'correction_analysis', input: input(message) },
      signal(),
    );

  it('answers the scripted mistake of the example of the spec', async () => {
    await expect(ask('Yesterday I go to the supermarket.')).resolves.toMatchObject({
      mistakes: [
        {
          wrong: 'I go',
          corrected: 'Yesterday I went to the supermarket.',
          kind: 'grammar',
          category: 'tense',
          changesMeaning: true,
        },
      ],
    });
  });

  it('knows messages with two and four mistakes, and ignores case', async () => {
    await expect(ask('YESTERDAY I GO TO THE SHOP AND BUY A APPLE.')).resolves.toMatchObject({
      mistakes: [{ category: 'tense' }, { category: 'article' }],
    });
    const four = (await ask('Yesterday I go to school and I see he friend with a apple.')) as {
      mistakes: unknown[];
    };
    expect(four.mistakes).toHaveLength(4);
  });

  it('finds nothing in a correct, an unknown or an empty message', async () => {
    await expect(ask('I like music.')).resolves.toEqual({ mistakes: [] });
    await expect(ask('Xin chào các bạn')).resolves.toEqual({ mistakes: [] });
    await expect(ask('')).resolves.toEqual({ mistakes: [] });
  });

  it('follows the triggers of the learner message', async () => {
    await expect(ask('trigger:generation_fail')).rejects.toMatchObject({ kind: 'unavailable' });
    await expect(ask('trigger:rate_limited')).rejects.toMatchObject({ kind: 'rate_limited' });
    await expect(ask('trigger:invalid_shape')).resolves.toEqual({ mistakes: 'not a list' });
    await expect(ask('trigger:slow')).resolves.toEqual({ mistakes: [] });
  });

  it('is not changed by a later call (every answer is a fresh copy)', async () => {
    const first = (await ask("She don't like coffee.")) as { mistakes: { wrong: string }[] };
    (first.mistakes[0] as { wrong: string }).wrong = 'changed';
    await expect(ask("She don't like coffee.")).resolves.toMatchObject({
      mistakes: [{ wrong: "don't" }],
    });
  });

  it('sends the schema and the purpose to the Gemini adapter like any other request', async () => {
    const calls: GenerateContentParameters[] = [];
    const llm = new GeminiStructuredLlm(
      {
        generateContent: (params) => {
          calls.push(params);
          return Promise.resolve(geminiAnswer());
        },
      },
      'gemini-3.5-flash-lite',
    );
    const schema = { type: 'object', properties: { mistakes: { type: 'array' } } };
    await llm.generateObject(
      { ...REQUEST, purpose: 'correction_analysis', jsonSchema: schema },
      signal(),
    );
    expect(calls[0]?.config).toMatchObject({ responseJsonSchema: schema });
  });
});

describe('createStructuredLlm', () => {
  const base = { LLM_MAX_OUTPUT_TOKENS: 256, TOPIC_GENERATION_TIMEOUT_MS: 10_000 };

  it('wraps every adapter, the fake included, in the time budget', () => {
    expect(createStructuredLlm({ ...base, LLM_PROVIDER: 'fake' })).toBeInstanceOf(
      TimedStructuredLlm,
    );
    expect(
      createStructuredLlm({ ...base, LLM_PROVIDER: 'ollama', LLM_MODEL_CHAT: 'qwen2.5:7b' }),
    ).toBeInstanceOf(TimedStructuredLlm);
    expect(
      createStructuredLlm({
        ...base,
        LLM_PROVIDER: 'gemini',
        GEMINI_API_KEY: 'key',
        LLM_MODEL_CHAT: 'gemini-3.5-flash-lite',
        LLM_MODEL_ANALYSIS: 'gemini-2.5-pro',
      }),
    ).toBeInstanceOf(TimedStructuredLlm);
  });

  it('needs the same settings as the chat model', () => {
    expect(() => createStructuredLlm({ ...base, LLM_PROVIDER: 'gemini' })).toThrow(
      /GEMINI_API_KEY/,
    );
    expect(() => createStructuredLlm({ ...base, LLM_PROVIDER: 'ollama' })).toThrow(
      /LLM_MODEL_CHAT/,
    );
  });
});
