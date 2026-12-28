import { eventSchema, ROUTING_KEYS } from '@echo-lingo/contracts';

import { NO_IMAGE_STATE } from '../src/images/image-state';
import * as fakeTools from '../src/llm/fake-tools';
import { itemKey } from '../src/reports/review-items';
import { SaveForReviewTool } from '../src/tools/save-for-review.tool';

import { InMemoryEventOutbox, InMemoryStore } from './support/in-memory-repositories';
import { VideoTurns } from './support/video-turns';

// Section 9 of the assignment: the AI calls a learning tool by itself. A word it saves becomes one
// review card, with the key the report gives the same word.

const args = {
  phrase: ' look forward to ',
  meaning_vi: 'mong đợi',
  example: 'I look forward to the trip.',
};

function setup() {
  const store = new InMemoryStore();
  const tool = new SaveForReviewTool(new InMemoryEventOutbox(store));
  const context = {
    userId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    level: 'B1' as const,
    signal: new AbortController().signal,
    pendingOfferTopic: null,
    images: NO_IMAGE_STATE,
  };
  return { store, tool, context };
}

describe('save_for_review', () => {
  it('puts one valid review event for this learner in the outbox', async () => {
    const { store, tool, context } = setup();
    const outcome = await tool.execute(args, context);

    expect(outcome).toEqual({
      result: { status: 'ok', saved: '"look forward to"' },
      continueWithResult: false,
    });
    expect(store.outbox).toHaveLength(1);
    const event = eventSchema(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY).parse(
      store.outbox[0]?.envelope,
    );
    expect(event.payload).toEqual({
      userId: context.userId,
      sessionId: context.sessionId,
      items: [
        {
          itemKey: itemKey('word', 'look forward to'),
          kind: 'word',
          group: 'vocabulary',
          prompt: 'look forward to',
          answer: 'mong đợi',
          example: 'I look forward to the trip.',
        },
      ],
    });
  });

  it.each([
    ['no phrase', { ...args, phrase: ' ' }],
    ['no meaning', { ...args, meaning_vi: undefined }],
    ['a phrase that is too long', { ...args, phrase: 'x'.repeat(121) }],
  ])('saves nothing with %s and says so to the model', async (_name, bad) => {
    const { store, tool, context } = setup();
    expect(await tool.execute(bad, context)).toEqual({
      result: { status: 'invalid' },
      continueWithResult: true,
    });
    expect(store.outbox).toEqual([]);
  });
});

describe('a learner who asks to save a word', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());

  it('gets one card, and the model is not asked again', async () => {
    const sessionId = await v.session();
    const before = v.t.store.outbox.length;
    const asked = v.requests.length;
    const { text } = await v.turn(sessionId, 'Please save the word "homesick" for me.');

    expect(v.t.store.outbox.slice(before).map(({ type }) => type)).toEqual([
      ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY,
    ]);
    expect(v.requests).toHaveLength(asked + 1);
    expect(v.requests.at(-1)?.systemInstruction).toContain('## Saving words for review');
    expect(text).not.toContain("couldn't save");
  });

  it('hears that nothing was saved when the database is down', async () => {
    const sessionId = await v.session();
    jest.spyOn(InMemoryEventOutbox.prototype, 'add').mockRejectedValueOnce(new Error('db down'));
    const { text } = await v.turn(sessionId, 'Please save the word "homesick" for me.');
    expect(text).toContain("couldn't save it now");
  });

  it.each([
    ['drops a stray token', 'opos!', ''],
    ['drops a leaked channel name', ' thought\nSorry, not saved.', ' Sorry, not saved.'],
    ['keeps a real line', 'Sorry, not saved.', ' Sorry, not saved.'],
  ])('%s that the model writes after its complete reply', async (_name, second, kept) => {
    const sessionId = await v.session();
    jest.spyOn(InMemoryEventOutbox.prototype, 'add').mockRejectedValueOnce(new Error('db down'));
    jest.spyOn(fakeTools, 'textAfterTool').mockReturnValueOnce(second);
    const { text } = await v.turn(sessionId, 'Please save the word "homesick" for me.');
    expect(text.split('Can you use it in a sentence?')[1]).toBe(kept);
  });
});
