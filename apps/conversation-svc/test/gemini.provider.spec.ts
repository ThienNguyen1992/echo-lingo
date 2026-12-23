import { ApiError, FinishReason } from '@google/genai';
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { Logger } from '@nestjs/common';

import { GeminiProvider, toContents } from '../src/llm/gemini.provider';
import type { GeminiModels } from '../src/llm/gemini.provider';
import { collectText, LlmError } from '../src/llm/llm-provider';
import type { LlmEvent, LlmRequest } from '../src/llm/llm-provider';

// T045 (feature 003, US2): the Gemini adapter, with the SDK replaced.

const REQUEST: LlmRequest = {
  purpose: 'reply',
  systemInstruction: 'You are Sam.',
  history: [
    { role: 'partner', text: 'Hi! How are you?' },
    { role: 'learner', text: 'I am fine.' },
  ],
};

const chunk = (text: string, extra: Partial<GenerateContentResponse> = {}) =>
  ({ candidates: [{ content: { parts: [{ text }] } }], ...extra }) as GenerateContentResponse;

const finished = (reason: FinishReason, text = '') =>
  ({
    candidates: [{ content: { parts: [{ text }] }, finishReason: reason }],
    usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 14, cachedContentTokenCount: 0 },
  }) as GenerateContentResponse;

function sdk(chunks: GenerateContentResponse[] | Error) {
  const calls: GenerateContentParameters[] = [];
  const models: GeminiModels = {
    generateContentStream: (params) => {
      calls.push(params);
      if (chunks instanceof Error) return Promise.reject(chunks);
      return Promise.resolve(
        (async function* () {
          for (const c of chunks) yield c;
        })(),
      );
    },
  };
  return { models, calls };
}

async function events(provider: GeminiProvider, signal = new AbortController().signal) {
  const all: LlmEvent[] = [];
  for await (const event of provider.streamChat(REQUEST, signal)) all.push(event);
  return all;
}

describe('GeminiProvider', () => {
  const options = { model: 'gemini-test-flash', maxOutputTokens: 256 };

  it('streams text pieces, then done with usage; sends the history and settings', async () => {
    const { models, calls } = sdk([
      chunk('Great '),
      chunk('to hear!'),
      finished(FinishReason.STOP),
    ]);
    const all = await events(new GeminiProvider(models, options));
    expect(all).toEqual([
      { type: 'text', text: 'Great ' },
      { type: 'text', text: 'to hear!' },
      {
        type: 'done',
        finishReason: 'stop',
        usage: { promptTokens: 120, outputTokens: 14, cachedTokens: 0 },
      },
    ]);
    const params = calls[0];
    expect(params?.model).toBe('gemini-test-flash');
    expect(params?.config).toMatchObject({
      systemInstruction: 'You are Sam.',
      maxOutputTokens: 256,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
    });
    expect(params?.config?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(params?.contents).toEqual(toContents(REQUEST.history));
  });

  it('starts with a user turn and joins consecutive turns of one side', () => {
    expect(
      toContents([
        { role: 'partner', text: 'Hi!' },
        { role: 'learner', text: 'a' },
        { role: 'learner', text: 'b' },
      ]).map((c) => [c.role, c.parts?.length]),
    ).toEqual([
      ['user', 1],
      ['model', 1],
      ['user', 2],
    ]);
  });

  it('MAX_TOKENS ends normally with finishReason max_tokens', async () => {
    const { models } = sdk([chunk('A long'), finished(FinishReason.MAX_TOKENS)]);
    expect((await events(new GeminiProvider(models, options))).at(-1)).toMatchObject({
      type: 'done',
      finishReason: 'max_tokens',
    });
  });

  it('SAFETY or a blocked prompt → LlmError blocked', async () => {
    for (const chunks of [
      [finished(FinishReason.SAFETY)],
      [{ promptFeedback: { blockReason: 'SAFETY' } } as GenerateContentResponse],
    ]) {
      const failure = await collectText(
        new GeminiProvider(sdk(chunks).models, options).streamChat(
          REQUEST,
          new AbortController().signal,
        ),
      ).catch((error: unknown) => error);
      expect(failure).toMatchObject({ kind: 'blocked', transient: false });
    }
  });

  it('429 → rate_limited with the retry delay; 503 → unavailable (transient)', async () => {
    const rateLimited = new ApiError({
      message: '{"error":{"details":[{"retryDelay": "3s"}]}}',
      status: 429,
    });
    const failure = await events(new GeminiProvider(sdk(rateLimited).models, options)).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(LlmError);
    expect(failure).toMatchObject({ kind: 'rate_limited', transient: true });
    expect((failure as LlmError).options.retryAfterMs).toBe(3000);

    const down = await events(
      new GeminiProvider(sdk(new ApiError({ message: 'down', status: 503 })).models, options),
    ).catch((error: unknown) => error);
    expect(down).toMatchObject({ kind: 'unavailable', transient: true });
  });

  it('an abort ends the stream quietly', async () => {
    const controller = new AbortController();
    const { models } = sdk([chunk('one '), chunk('two'), finished(FinishReason.STOP)]);
    const seen: LlmEvent[] = [];
    for await (const event of new GeminiProvider(models, options).streamChat(
      REQUEST,
      controller.signal,
    )) {
      seen.push(event);
      controller.abort();
    }
    expect(seen).toEqual([{ type: 'text', text: 'one ' }]);
  });

  it('logs token counts but never the text', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { models } = sdk([chunk('secret words'), finished(FinishReason.STOP)]);
    await events(new GeminiProvider(models, options));
    const lines = log.mock.calls.map((call) => String(call[0]));
    expect(lines.some((line) => line.includes('prompt=120') && line.includes('output=14'))).toBe(
      true,
    );
    expect(lines.some((line) => line.includes('secret'))).toBe(false);
    log.mockRestore();
  });
});
