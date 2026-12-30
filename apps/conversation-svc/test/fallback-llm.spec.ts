import { FallbackLlmProvider, FallbackStructuredLlm } from '../src/llm/fallback-llm';
import { collectText, LlmError, LlmProvider } from '../src/llm/llm-provider';
import type { LlmEvent, LlmRequest } from '../src/llm/llm-provider';
import { createLlmProvider, createStructuredLlm } from '../src/llm/llm.module';
import { StructuredLlm } from '../src/llm/structured-llm';
import type { StructuredRequest } from '../src/llm/structured-llm';

const REQUEST: LlmRequest = { purpose: 'reply', systemInstruction: 's', history: [] };
const OBJECT: StructuredRequest = {
  purpose: 'word_meaning',
  systemInstruction: 's',
  input: 'i',
  jsonSchema: {},
};
const quotaOut = () => new LlmError('rate_limited', 'no quota left', { transient: true });
const refused = () => new LlmError('blocked', 'refused');
const signal = () => new AbortController().signal;

/** Says `text` (when there is one), then fails with `error` (when there is one). */
class Chat extends LlmProvider {
  calls = 0;
  constructor(
    private readonly text?: string,
    private readonly error?: Error,
  ) {
    super();
  }
  async *streamChat(): AsyncIterable<LlmEvent> {
    this.calls += 1;
    if (this.text) yield await Promise.resolve({ type: 'text' as const, text: this.text });
    if (this.error) throw this.error;
  }
}

class Objects extends StructuredLlm {
  calls = 0;
  constructor(private readonly answer: () => Promise<unknown>) {
    super();
  }
  generateObject(): Promise<unknown> {
    this.calls += 1;
    return this.answer();
  }
}

describe('FallbackLlmProvider', () => {
  const talk = (first: Chat, second: Chat, stop = signal()) =>
    collectText(new FallbackLlmProvider(first, second).streamChat(REQUEST, stop));

  it('lets the second model answer when the first has no quota left', async () => {
    const local = new Chat('hello');
    await expect(talk(new Chat(undefined, quotaOut()), local)).resolves.toBe('hello');
    await expect(talk(new Chat('hi'), local)).resolves.toBe('hi');
    expect(local.calls).toBe(1);
  });

  it('does not start a second reply after the first words', async () => {
    const local = new Chat('hello');
    await expect(talk(new Chat('Well, ', quotaOut()), local)).rejects.toMatchObject({
      kind: 'rate_limited',
    });
    expect(local.calls).toBe(0);
  });

  it('never passes on a refused message, nor a turn the learner stopped', async () => {
    const local = new Chat('hello');
    await expect(talk(new Chat(undefined, refused()), local)).rejects.toMatchObject({
      kind: 'blocked',
    });
    await expect(
      talk(new Chat(undefined, quotaOut()), local, AbortSignal.abort()),
    ).rejects.toThrow();
    expect(local.calls).toBe(0);
  });
});

describe('FallbackStructuredLlm', () => {
  it('asks the second model after a failure, not after a refusal', async () => {
    const local = new Objects(() => Promise.resolve({ ok: true }));
    const ask = (error: Error) =>
      new FallbackStructuredLlm(new Objects(() => Promise.reject(error)), local).generateObject(
        OBJECT,
        signal(),
      );
    await expect(ask(quotaOut())).resolves.toEqual({ ok: true });
    await expect(ask(refused())).rejects.toMatchObject({ kind: 'blocked' });
    expect(local.calls).toBe(1);
  });
});

describe('LLM_FALLBACK_MODEL', () => {
  const config = {
    LLM_PROVIDER: 'gemini' as const,
    GEMINI_API_KEY: 'test-key-not-real',
    LLM_MODEL_CHAT: 'gemini-test',
    LLM_FALLBACK_MODEL: 'qwen-test',
    LLM_MAX_OUTPUT_TOKENS: 256,
    TOPIC_GENERATION_TIMEOUT_MS: 5000,
  };
  afterEach(() => jest.restoreAllMocks());

  /** Google answers 429; Ollama answers `content`. */
  const network = (content: string) =>
    jest.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const target = url instanceof Request ? url.url : String(url);
      return Promise.resolve(
        target.startsWith('http://localhost:11434/')
          ? new Response(JSON.stringify({ message: { content }, done: true }))
          : new Response('{"error":{"code":429,"message":"quota"}}', { status: 429 }),
      );
    });

  it('makes the local model answer both kinds of request when Google says 429', async () => {
    network('hello');
    const text = collectText(createLlmProvider(config).streamChat(REQUEST, signal()));
    await expect(text).resolves.toBe('hello');

    network('{"ok":true}');
    const onLocalAnswer = jest.fn();
    await expect(
      createStructuredLlm(config).generateObject({ ...OBJECT, onLocalAnswer }, signal()),
    ).resolves.toEqual({ ok: true });
    expect(onLocalAnswer).toHaveBeenCalledTimes(1);
  });
});
