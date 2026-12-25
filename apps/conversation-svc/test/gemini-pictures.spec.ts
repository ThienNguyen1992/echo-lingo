import { ApiError, FinishReason } from '@google/genai';
import type { Content, GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { Logger } from '@nestjs/common';

import { addPictures, GeminiProvider } from '../src/llm/gemini.provider';
import type { GeminiModels } from '../src/llm/gemini.provider';
import { collectText, LlmError } from '../src/llm/llm-provider';
import type { LlmPicture, LlmRequest } from '../src/llm/llm-provider';

// T022 (feature 007, research R5): pictures go to Gemini as inline parts, after the last user turn.
const OPTIONS = { model: 'gemini-test-flash', maxOutputTokens: 256 };
const PICTURES: LlmPicture[] = [
  { label: 'Picture 1 (market)', mime: 'image/jpeg', data: Uint8Array.from([255, 216, 255, 1]) },
  { label: "The learner's own photo", mime: 'image/png', data: Uint8Array.from([137, 80, 78, 71]) },
];
const REQUEST: LlmRequest = {
  purpose: 'reply',
  systemInstruction: 'You are Sam.',
  history: [
    { role: 'partner', text: 'Hi!' },
    { role: 'learner', text: 'Look at this.' },
  ],
  pictures: PICTURES,
};

const answer = (text: string) =>
  ({
    candidates: [{ content: { parts: [{ text }] }, finishReason: FinishReason.STOP }],
  }) as GenerateContentResponse;

/** An SDK that answers each call from a script: a failure to throw or a text to stream. */
function sdk(script: Array<Error | string>) {
  const calls: GenerateContentParameters[] = [];
  const models: GeminiModels = {
    generateContentStream: (params) => {
      calls.push(params);
      const next = script.shift() ?? 'ok';
      if (next instanceof Error) return Promise.reject(next);
      return Promise.resolve(
        (async function* () {
          yield answer(next);
        })(),
      );
    },
  };
  return { models, calls };
}

const run = (provider: GeminiProvider, request = REQUEST) =>
  collectText(provider.streamChat(request, new AbortController().signal));
const lastUser = (call: GenerateContentParameters | undefined) =>
  (call?.contents as Content[]).at(-1);

describe('Gemini pictures', () => {
  it('adds each picture, named by a text part, at the end of the last learner turn', async () => {
    const { models, calls } = sdk(['It looks like a market.']);
    expect(await run(new GeminiProvider(models, OPTIONS))).toBe('It looks like a market.');
    const contents = calls[0]?.contents as Content[];
    expect(contents.map((content) => content.role)).toEqual(['user', 'model', 'user']);
    expect(lastUser(calls[0])?.parts).toEqual([
      { text: 'Look at this.' },
      { text: 'Picture 1 (market):' },
      {
        inlineData: {
          mimeType: 'image/jpeg',
          data: Buffer.from([255, 216, 255, 1]).toString('base64'),
        },
      },
      { text: "The learner's own photo:" },
      {
        inlineData: {
          mimeType: 'image/png',
          data: Buffer.from([137, 80, 78, 71]).toString('base64'),
        },
      },
    ]);
  });

  it('adds them after the function response in a tool round', async () => {
    const { models, calls } = sdk(['Here you are.']);
    const request: LlmRequest = {
      ...REQUEST,
      toolResult: {
        call: { name: 'show_image', args: { subjects: 'market' } },
        result: { status: 'ok' },
      },
    };
    await run(new GeminiProvider(models, OPTIONS), request);
    const parts = lastUser(calls[0])?.parts ?? [];
    expect(parts[0]).toMatchObject({ functionResponse: { name: 'show_image' } });
    expect(parts).toHaveLength(5);
    expect(parts[1]).toEqual({ text: 'Picture 1 (market):' });
  });

  it('sends nothing extra when there are no pictures', async () => {
    const { models, calls } = sdk(['Hi.']);
    const plain: LlmRequest = { ...REQUEST };
    delete plain.pictures;
    await run(new GeminiProvider(models, OPTIONS), plain);
    expect(lastUser(calls[0])?.parts).toEqual([{ text: 'Look at this.' }]);
    await run(new GeminiProvider(sdk(['Hi.']).models, OPTIONS), { ...plain, pictures: [] });
  });

  it('puts the pictures on an opener, whose only turn is the instruction', async () => {
    const { models, calls } = sdk(['What can you see?']);
    await run(new GeminiProvider(models, OPTIONS), {
      purpose: 'opener',
      systemInstruction: 'x',
      history: [],
      instruction: 'Start by showing a picture.',
      pictures: PICTURES.slice(0, 1),
    });
    expect(lastUser(calls[0])?.parts).toHaveLength(3);
  });

  it('asks once more without the pictures when the model refuses them', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const refusal = new ApiError({ message: 'image not supported', status: 400 });
    const { models, calls } = sdk([refusal, 'Tell me more.']);
    expect(await run(new GeminiProvider(models, OPTIONS))).toBe('Tell me more.');
    expect(calls).toHaveLength(2);
    expect(lastUser(calls[0])?.parts).toHaveLength(5);
    expect(lastUser(calls[1])?.parts).toEqual([{ text: 'Look at this.' }]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('does not retry for a failure that is not about the request, or for a request with no pictures', async () => {
    const down = new ApiError({ message: 'overloaded', status: 503 });
    const { models, calls } = sdk([down]);
    await expect(run(new GeminiProvider(models, OPTIONS))).rejects.toBeInstanceOf(LlmError);
    expect(calls).toHaveLength(1);
    const plain = sdk([new ApiError({ message: 'bad', status: 400 })]);
    const noPictures: LlmRequest = { ...REQUEST };
    delete noPictures.pictures;
    await expect(run(new GeminiProvider(plain.models, OPTIONS), noPictures)).rejects.toBeInstanceOf(
      LlmError,
    );
    expect(plain.calls).toHaveLength(1);
  });

  it('retries at most once', async () => {
    const refusal = () => new ApiError({ message: 'image not supported', status: 400 });
    const { models, calls } = sdk([refusal(), refusal()]);
    await expect(run(new GeminiProvider(models, OPTIONS))).rejects.toBeInstanceOf(LlmError);
    expect(calls).toHaveLength(2);
  });
});

describe('addPictures', () => {
  it("starts a user turn when the last content is the model's", () => {
    const contents: Content[] = [{ role: 'model', parts: [{ text: 'Hello' }] }];
    addPictures(contents, PICTURES.slice(0, 1));
    expect(contents.map((content) => content.role)).toEqual(['model', 'user']);
  });
});
