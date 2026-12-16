import { FinishReason, Type } from '@google/genai';
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';

import { GeminiProvider, toFunctionDeclaration, toolRound } from '../src/llm/gemini.provider';
import type { GeminiModels } from '../src/llm/gemini.provider';
import type { LlmEvent, LlmRequest, LlmToolDeclaration } from '../src/llm/llm-provider';

// T016 (feature 006, research R2): function calling through the Gemini adapter, SDK replaced.

const OFFER: LlmToolDeclaration = {
  name: 'offer_video',
  description: 'Record that you offered a video.',
  parameters: { topic: 'What the video is about' },
};
const SUGGEST: LlmToolDeclaration = {
  name: 'suggest_youtube_video',
  description: 'Find videos the learner agreed to.',
  parameters: {},
};

const REQUEST: LlmRequest = {
  purpose: 'reply',
  systemInstruction: 'You are Sam.',
  history: [
    { role: 'partner', text: 'Would you like to watch a video about pho?' },
    { role: 'learner', text: 'Yes, please.' },
  ],
  tools: [OFFER, SUGGEST],
};

const text = (value: string) =>
  ({ candidates: [{ content: { parts: [{ text: value }] } }] }) as GenerateContentResponse;
const call = (name: string, args: Record<string, unknown>, extra: object = {}) =>
  ({
    candidates: [
      {
        content: { parts: [{ functionCall: { name, args }, ...extra }] },
        finishReason: FinishReason.STOP,
      },
    ],
    usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 5 },
  }) as GenerateContentResponse;

function sdk(chunks: GenerateContentResponse[]) {
  const calls: GenerateContentParameters[] = [];
  const models: GeminiModels = {
    generateContentStream: (params) => {
      calls.push(params);
      return Promise.resolve(
        (async function* () {
          for (const c of chunks) yield c;
        })(),
      );
    },
  };
  return { models, calls };
}

async function run(provider: GeminiProvider, request: LlmRequest) {
  const all: LlmEvent[] = [];
  for await (const event of provider.streamChat(request, new AbortController().signal))
    all.push(event);
  return all;
}

const options = { model: 'gemini-test-flash', maxOutputTokens: 256 };

describe('toFunctionDeclaration', () => {
  it('maps a tool with a parameter to an object of required strings', () => {
    expect(toFunctionDeclaration(OFFER)).toEqual({
      name: 'offer_video',
      description: 'Record that you offered a video.',
      parameters: {
        type: Type.OBJECT,
        properties: { topic: { type: Type.STRING, description: 'What the video is about' } },
        required: ['topic'],
      },
    });
  });

  it('leaves out the parameters of a tool without any', () => {
    expect(toFunctionDeclaration(SUGGEST)).toEqual({
      name: 'suggest_youtube_video',
      description: 'Find videos the learner agreed to.',
    });
  });
});

describe('GeminiProvider with tools', () => {
  it('declares the tools of the request, and none when there are none', async () => {
    const { models, calls } = sdk([text('Hi')]);
    await run(new GeminiProvider(models, options), REQUEST);
    await run(new GeminiProvider(models, options), { ...REQUEST, tools: undefined });
    await run(new GeminiProvider(models, options), { ...REQUEST, tools: [] });
    expect(calls[0]?.config?.tools).toEqual([
      { functionDeclarations: [toFunctionDeclaration(OFFER), toFunctionDeclaration(SUGGEST)] },
    ]);
    expect(calls[1]?.config).not.toHaveProperty('tools');
    expect(calls[2]?.config).not.toHaveProperty('tools');
  });

  it('streams the text, then the call, then done', async () => {
    const { models } = sdk([
      text('Would you like to watch a video? '),
      call('offer_video', { topic: 'how pho is made' }),
    ]);
    const all = await run(new GeminiProvider(models, options), REQUEST);
    expect(all.map((e) => e.type)).toEqual(['text', 'tool_call', 'done']);
    const toolCall = all[1];
    expect(toolCall).toMatchObject({
      type: 'tool_call',
      call: { name: 'offer_video', args: { topic: 'how pho is made' } },
    });
  });

  it('keeps the whole model turn, including a thought signature, to send back', async () => {
    const { models } = sdk([
      text('Sure. '),
      call('suggest_youtube_video', {}, { thoughtSignature: 'sig-123' }),
    ]);
    const all = await run(new GeminiProvider(models, options), REQUEST);
    const raw = all.flatMap((e) => (e.type === 'tool_call' ? [e.call.raw] : []))[0];
    expect(raw).toEqual([
      { text: 'Sure. ' },
      { functionCall: { name: 'suggest_youtube_video', args: {} }, thoughtSignature: 'sig-123' },
    ]);
  });

  it('answers only the first of two calls in one turn', async () => {
    const { models } = sdk([
      call('offer_video', { topic: 'a' }),
      call('offer_video', { topic: 'b' }),
    ]);
    const all = await run(new GeminiProvider(models, options), REQUEST);
    expect(all.filter((e) => e.type === 'tool_call')).toHaveLength(1);
    expect(all[0]).toMatchObject({ call: { args: { topic: 'a' } } });
  });

  it('sends the model turn and the function response after the history on the second request', async () => {
    const first = sdk([
      text('Sure. '),
      call('suggest_youtube_video', {}, { thoughtSignature: 's' }),
    ]);
    const events = await run(new GeminiProvider(first.models, options), REQUEST);
    const [toolCall] = events.flatMap((e) => (e.type === 'tool_call' ? [e.call] : []));
    if (!toolCall) throw new Error('the model made no call');

    const second = sdk([text('Here are some videos!')]);
    await run(new GeminiProvider(second.models, options), {
      ...REQUEST,
      toolResult: { call: toolCall, result: { status: 'ok', videos: [{ title: 'T' }] } },
    });
    const contents = second.calls[0]?.contents as Array<{ role: string; parts: object[] }>;
    // The partner's first turn gets a short learner turn before it, as for every request.
    expect(contents.map((c) => c.role)).toEqual(['user', 'model', 'user', 'model', 'user']);
    expect(contents.at(-2)).toEqual({
      role: 'model',
      parts: [
        { text: 'Sure. ' },
        { functionCall: { name: 'suggest_youtube_video', args: {} }, thoughtSignature: 's' },
      ],
    });
    expect(contents.at(-1)).toEqual({
      role: 'user',
      parts: [
        {
          functionResponse: {
            name: 'suggest_youtube_video',
            response: { status: 'ok', videos: [{ title: 'T' }] },
          },
        },
      ],
    });
    // The tools stay declared on the second request.
    expect(second.calls[0]?.config?.tools).toBeDefined();
  });
});

describe('toolRound', () => {
  it('rebuilds the call from its name and arguments when no raw turn was kept', () => {
    expect(
      toolRound({ call: { name: 'offer_video', args: { topic: 't' } }, result: { status: 'ok' } }),
    ).toEqual([
      { role: 'model', parts: [{ functionCall: { name: 'offer_video', args: { topic: 't' } } }] },
      {
        role: 'user',
        parts: [{ functionResponse: { name: 'offer_video', response: { status: 'ok' } } }],
      },
    ]);
  });
});
