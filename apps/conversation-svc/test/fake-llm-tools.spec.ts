import { FakeLlmProvider } from '../src/llm/fake-llm.provider';
import { textAfterTool, topicOf } from '../src/llm/fake-tools';
import type { LlmEvent, LlmRequest, LlmToolDeclaration } from '../src/llm/llm-provider';
import { OllamaProvider } from '../src/llm/ollama.provider';

// T015 (feature 006): the scripted partner calls the two video tools, like the real model would.

const TOOLS: LlmToolDeclaration[] = [
  { name: 'offer_video', description: 'offer', parameters: { topic: 'the topic' } },
  { name: 'suggest_youtube_video', description: 'suggest', parameters: {} },
];

function reply(text: string, extra: Partial<LlmRequest> = {}): LlmRequest {
  return {
    purpose: 'reply',
    systemInstruction: 'You are Sam.',
    history: [{ role: 'learner', text }],
    tools: TOOLS,
    ...extra,
  };
}

async function events(request: LlmRequest): Promise<LlmEvent[]> {
  const all: LlmEvent[] = [];
  for await (const event of new FakeLlmProvider().streamChat(
    request,
    new AbortController().signal,
  )) {
    all.push(event);
  }
  return all;
}

const textOf = (all: LlmEvent[]) => all.map((e) => (e.type === 'text' ? e.text : '')).join('');
const callsOf = (all: LlmEvent[]) => all.flatMap((e) => (e.type === 'tool_call' ? [e.call] : []));

describe('FakeLlmProvider with tools', () => {
  it('asks first and calls offer_video with the topic when the learner wishes to see something', async () => {
    const all = await events(reply('I wonder what it looks like when people make pho.'));
    expect(textOf(all)).toBe(
      'That sounds fun! Would you like to watch a short video about how pho is made?',
    );
    expect(callsOf(all)).toEqual([{ name: 'offer_video', args: { topic: 'how pho is made' } }]);
    expect(all.at(-2)?.type).toBe('tool_call');
    expect(all.at(-1)).toMatchObject({ type: 'done' });
  });

  it('takes the topic after "about" for an unknown subject', async () => {
    const all = await events(reply('Can you show me a video about volcanoes?'));
    expect(callsOf(all)).toEqual([{ name: 'offer_video', args: { topic: 'volcanoes' } }]);
  });

  it('calls suggest_youtube_video only when the learner agrees to a pending offer', async () => {
    const pending = reply('Yes, please.', {
      systemInstruction: 'You are Sam.\nPending video offer: "how pho is made"',
    });
    const all = await events(pending);
    expect(callsOf(all)).toEqual([{ name: 'suggest_youtube_video', args: {} }]);
    expect(textOf(all)).toContain('Let me find something');
    const withoutOffer = await events(reply('Yes, please.'));
    expect(callsOf(withoutOffer)).toEqual([]);
  });

  it('writes a line about the result of a tool, without calling again', async () => {
    const call = { name: 'suggest_youtube_video', args: {} };
    for (const [result, expected] of [
      [{ status: 'ok' }, 'Here are some videos'],
      [{ status: 'none' }, "couldn't find"],
      [{ status: 'unavailable' }, "can't show videos right now"],
      [{ status: 'no_offer' }, 'Which video do you mean'],
    ] as const) {
      const all = await events(reply('Yes', { toolResult: { call, result } }));
      expect(textOf(all)).toContain(expected);
      expect(callsOf(all)).toEqual([]);
      expect(textAfterTool(result)).toContain(expected);
    }
  });

  it('does not call a tool for an ordinary sentence, without tools, or for an opener', async () => {
    expect(callsOf(await events(reply('I like pho.')))).toEqual([]);
    expect(callsOf(await events(reply('Show me a video about pho', { tools: undefined })))).toEqual(
      [],
    );
    expect(
      callsOf(await events({ ...reply('Show me a video about pho'), purpose: 'opener' })),
    ).toEqual([]);
  });

  it('does not offer when only one of the tools is declared', async () => {
    const only = [TOOLS[1] as LlmToolDeclaration];
    expect(callsOf(await events(reply('Show me a video about pho', { tools: only })))).toEqual([]);
  });
});

describe('topicOf', () => {
  it.each([
    ['I wonder how people make pho', 'how pho is made'],
    ['Show me a video about the moon landing!', 'the moon landing'],
    ['I want to see something funny', 'I want to see something funny'],
  ])('reads %s as %s', (text, topic) => {
    expect(topicOf(text)).toBe(topic);
  });

  it('cuts to 120 characters', () => {
    expect(topicOf(`about ${'x'.repeat(300)}`)).toHaveLength(120);
  });
});

describe('OllamaProvider with tools', () => {
  it('does not send tools: the local model has no function calling', async () => {
    const bodies: unknown[] = [];
    const provider = new OllamaProvider(
      { baseUrl: 'http://ollama.test', model: 'm', maxOutputTokens: 10 },
      async (_url, init) => {
        bodies.push(JSON.parse(String(init.body)));
        return new Response('{"message":{"content":"hi"},"done":true}\n');
      },
    );
    for await (const _ of provider.streamChat(reply('hello'), new AbortController().signal)) void _;
    expect(JSON.stringify(bodies[0])).not.toContain('offer_video');
    expect(bodies[0]).not.toHaveProperty('tools');
  });
});
