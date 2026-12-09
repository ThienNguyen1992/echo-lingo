import { FAKE_OPENER, FAKE_TRIGGERS, FakeLlmProvider } from '../src/llm/fake-llm.provider';
import { collectText, LlmError } from '../src/llm/llm-provider';
import type { LlmEvent, LlmRequest } from '../src/llm/llm-provider';
import { createLlmProvider } from '../src/llm/llm.module';
import { ResilientLlmProvider } from '../src/llm/resilient-llm.provider';

// T016-T017 (feature 003): the LlmProvider port and its scripted fake.

function reply(text: string): LlmRequest {
  return {
    purpose: 'reply',
    systemInstruction: 'test',
    history: [{ role: 'learner', text }],
  };
}

async function events(stream: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const all: LlmEvent[] = [];
  for await (const event of stream) all.push(event);
  return all;
}

describe('FakeLlmProvider', () => {
  const fake = new FakeLlmProvider();
  const signal = new AbortController().signal;

  it('opens with the scripted greeting, in pieces, then done', async () => {
    const all = await events(
      fake.streamChat({ purpose: 'opener', systemInstruction: 'x', history: [] }, signal),
    );
    expect(all.length).toBeGreaterThan(2);
    expect(all.at(-1)).toMatchObject({ type: 'done', finishReason: 'stop' });
    const text = all.map((e) => (e.type === 'text' ? e.text : '')).join('');
    expect(text).toBe(FAKE_OPENER);
  });

  it('ends a normal reply with a question', async () => {
    const text = await collectText(fake.streamChat(reply('I like football'), signal));
    expect(text.trim().endsWith('?')).toBe(true);
  });

  it('recasts "Yesterday I go …" with the past tense (US3)', async () => {
    const text = await collectText(
      fake.streamChat(reply('Yesterday I go to the market with my mom'), signal),
    );
    expect(text).toContain('went');
  });

  it.each([
    [FAKE_TRIGGERS.UNAVAILABLE, 'unavailable', true],
    [FAKE_TRIGGERS.RATE_LIMITED, 'rate_limited', true],
    [FAKE_TRIGGERS.BLOCKED, 'blocked', false],
  ] as const)('throws LlmError for %s', async (trigger, kind, transient) => {
    const failure = await collectText(fake.streamChat(reply(`hi ${trigger}`), signal)).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(LlmError);
    expect(failure).toMatchObject({ kind, transient });
  });

  it('fails after some text for fail_after_text', async () => {
    const seen: string[] = [];
    const failure = await (async () => {
      for await (const event of fake.streamChat(reply(FAKE_TRIGGERS.FAIL_AFTER_TEXT), signal)) {
        if (event.type === 'text') seen.push(event.text);
      }
    })().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(LlmError);
    expect(seen).toHaveLength(3);
  });

  it('stops yielding as soon as the request is aborted (Stop, FR-007)', async () => {
    const slow = new FakeLlmProvider({ slowDelayMs: 20 });
    const controller = new AbortController();
    const seen: LlmEvent[] = [];
    for await (const event of slow.streamChat(reply('tell me a long story'), controller.signal)) {
      seen.push(event);
      if (seen.length === 2) controller.abort();
    }
    expect(seen).toHaveLength(2);
    expect(seen.every((e) => e.type === 'text')).toBe(true);
  });
});

describe('createLlmProvider', () => {
  it('gives the fake by default', () => {
    expect(createLlmProvider({ LLM_PROVIDER: 'fake', LLM_MAX_OUTPUT_TOKENS: 256 })).toBeInstanceOf(
      FakeLlmProvider,
    );
  });

  it('names the missing Gemini settings', () => {
    expect(() => createLlmProvider({ LLM_PROVIDER: 'gemini', LLM_MAX_OUTPUT_TOKENS: 256 })).toThrow(
      /GEMINI_API_KEY/,
    );
    expect(() => createLlmProvider({ LLM_PROVIDER: 'gemini', LLM_MAX_OUTPUT_TOKENS: 256 })).toThrow(
      /LLM_MODEL_CHAT/,
    );
  });

  it('names the missing Ollama model, and needs no key', () => {
    expect(() => createLlmProvider({ LLM_PROVIDER: 'ollama', LLM_MAX_OUTPUT_TOKENS: 256 })).toThrow(
      /LLM_MODEL_CHAT/,
    );
    const provider = createLlmProvider({
      LLM_PROVIDER: 'ollama',
      LLM_MODEL_CHAT: 'qwen2.5:7b',
      LLM_MAX_OUTPUT_TOKENS: 256,
    });
    expect(provider).toBeInstanceOf(ResilientLlmProvider);
  });

  it('wraps Gemini in the resilience decorator (T049)', () => {
    const provider = createLlmProvider({
      LLM_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'test-key-not-real',
      LLM_MODEL_CHAT: 'gemini-test-flash',
      LLM_MAX_OUTPUT_TOKENS: 256,
    });
    expect(provider).toBeInstanceOf(ResilientLlmProvider);
  });
});
