import { CEFR_LEVELS } from '@echo-lingo/contracts';
import type { CefrLevel } from '@echo-lingo/contracts';

import type { LlmEvent } from '../src/llm/llm-provider';
import { PromptBundle } from '../src/prompts/prompt-bundle';
import { turnNote } from '../src/prompts/turn-note';
import { TALK_MOVES } from '../src/turns/moves/talk-moves';
import { withoutLastQuestion } from '../src/turns/steps/without-last-question';

describe('turnNote', () => {
  const bundle = PromptBundle.load();

  it('is one filled-in paragraph for every level and move', () => {
    for (const level of CEFR_LEVELS) {
      for (const { name } of TALK_MOVES) {
        const note = turnNote(bundle, level, name);
        expect(note).toMatch(/^\(Note for Sam, .*\.\)$/);
        expect(note).not.toMatch(/\{\{|###|\n/);
      }
    }
  });

  it('gives a beginner a shorter story, and says what the reply does', () => {
    expect(turnNote(bundle, 'A1', 'story')).toContain('tell a story, 5 or 6 sentences long');
    expect(turnNote(bundle, 'B1', 'story')).toContain('tell a story, 10 to 15 sentences long');
    expect(turnNote(bundle, 'B1', 'chat')).toContain('the usual length');
  });
});

describe('the reminder about the last reply', () => {
  const bundle = PromptBundle.load();
  const reminds = (level: CefrLevel, lastReply: string) =>
    turnNote(bundle, level, 'chat', lastReply).includes('too short and simple');

  it('asks for richer sentences when they were too short for the level', () => {
    const long =
      'When I finally got to the station, the last train, which I had hoped to catch, had already left.';
    expect(reminds('C1', 'I like it. It’s good.')).toBe(true);
    expect(reminds('C1', long)).toBe(false);
    expect(reminds('C1', '')).toBe(false);
    expect(reminds('A2', 'I like it. It’s good.')).toBe(false);
  });
});

describe('withoutLastQuestion', () => {
  const DONE: LlmEvent = { type: 'done', finishReason: 'stop' };
  async function* stream(pieces: string[], extra: LlmEvent[] = []): AsyncGenerator<LlmEvent> {
    for (const text of pieces) yield await Promise.resolve<LlmEvent>({ type: 'text', text });
    yield* extra;
    yield DONE;
  }
  const run = async (events: AsyncIterable<LlmEvent>) => {
    const all: LlmEvent[] = [];
    for await (const event of withoutLastQuestion(events)) all.push(event);
    const text = all.map((event) => (event.type === 'text' ? event.text : '')).join('');
    return { text, last: all.at(-1) };
  };

  it('drops the questions at the end only', async () => {
    const pieces = [
      'I like Hulk mo',
      're. Why? He is hon',
      'est. What about you? Who is ',
      'best?',
    ];
    await expect(run(stream(pieces))).resolves.toEqual({
      text: 'I like Hulk more. Why? He is honest.',
      last: DONE,
    });
  });

  it('keeps a reply that is only a question, or that belongs to a tool', async () => {
    await expect(run(stream(['Who is your hero?']))).resolves.toMatchObject({
      text: 'Who is your hero?',
    });
    const call: LlmEvent = { type: 'tool_call', call: { name: 'offer_video', args: {} } };
    const offer = 'Cooking is fun to watch. Shall I find a video?';
    await expect(run(stream([offer], [call]))).resolves.toMatchObject({ text: offer });
  });
});
