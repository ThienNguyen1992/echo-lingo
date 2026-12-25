import { randomUUID } from 'node:crypto';

import type { ConversationMode } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import type { LearnerProfile } from '../src/learners/learner-profile.client';
import { FakeTextEmbedder } from '../src/memory/fake-text-embedder';
import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { ImageTalkMode } from '../src/modes/image-talk.mode';
import { LibraryTopicMode } from '../src/modes/library-topic.mode';
import { ConversationModeRegistry } from '../src/modes/mode.registry';
import { RecallMemoriesStep } from '../src/turns/steps/recall-memories.step';
import { newTurnContext } from '../src/turns/turn-step';
import type { TurnContext } from '../src/turns/turn-step';

import { FakeClock } from './support/fake-clock';
import { InMemoryMemoryRepository, InMemoryStore } from './support/in-memory-repositories';

// T030 (feature 016, US4): the search for memories never delays or breaks a reply (FR-008, FR-011).

const USER = randomUUID();
const SAID = 'My cat slept all day.';
const LIMIT_MS = 50;

async function setup() {
  const store = new InMemoryStore();
  const embedder = new FakeTextEmbedder();
  const memories = new InMemoryMemoryRepository(store);
  const add = async (text: string, userId = USER) => {
    const id = randomUUID();
    store.memories.push({
      id,
      userId,
      kind: 'other',
      text,
      sessionId: randomUUID(),
      source: text,
      lastSeenAt: new Date('2026-12-01'),
      embedding: (await embedder.embed([text]))?.[0] ?? null,
    });
    return id;
  };
  const cat = await add('Has a cat called Miu');
  await add('Likes green tea');
  await add('Has a cat too', randomUUID());

  const modes = new ConversationModeRegistry([
    new FreeTalkMode(),
    new ImageTalkMode(),
    new LibraryTopicMode(),
  ]);
  const step = new RecallMemoriesStep(modes, embedder, memories, new FakeClock(), {
    MEMORY_RECALL_TIMEOUT_MS: LIMIT_MS,
  });
  const embed = jest.spyOn(embedder, 'embed');
  const next = jest.fn(() => Promise.resolve());

  async function run(input = SAID, profile: unknown = { memoryEnabled: true }, mode = 'free') {
    const context: TurnContext = {
      ...newTurnContext({
        session: { userId: USER, mode: mode as ConversationMode } as TurnContext['session'],
        body: {},
        signal: new AbortController().signal,
        emit: {} as TurnContext['emit'],
      }),
      input,
      profile: profile as LearnerProfile,
    };
    await step.handle(context, next);
    return context;
  }
  return { store, embedder, memories, embed, next, run, add, cat };
}

describe('RecallMemoriesStep', () => {
  let logged: unknown[][];
  beforeEach(() => {
    logged = [];
    jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation((...args: unknown[]) => void logged.push(args));
  });
  afterEach(() => jest.restoreAllMocks());

  it("gives the partner the learner's closest memories, at most 3, and marks them", async () => {
    const { run, store, cat, add } = await setup();
    await add('Plays chess');
    await add('Studies nursing');
    const context = await run();
    expect(context.memories).toHaveLength(3);
    expect(context.memories?.[0]).toMatchObject({ id: cat, text: 'Has a cat called Miu' });
    expect(context.memories?.map((m) => m.text)).not.toContain('Has a cat too');
    const marked = store.memories.filter((m) => m.lastUsedAt).map((m) => m.id);
    expect(new Set(marked)).toEqual(new Set(context.memories?.map((m) => m.id)));
    expect(context.timer.has('recallMs')).toBe(true);
  });

  it.each([
    ['memory is off', SAID, { memoryEnabled: false }, 'free'],
    ['the profile could not be read', SAID, undefined, 'free'],
    ['the session is about a topic', SAID, { memoryEnabled: true }, 'topic'],
  ])('asks for nothing and says nothing about memory when %s', async (_, input, profile, mode) => {
    const { run, embed, next } = await setup();
    embed.mockClear();
    // `undefined` would take the default profile.
    expect((await run(input, profile ?? null, mode)).memories).toBeUndefined();
    expect(embed).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each(['', 'Yes, sure.'])('searches nothing for %j, but keeps the rules', async (input) => {
    const { run, embed } = await setup();
    embed.mockClear();
    expect((await run(input)).memories).toEqual([]);
    expect(embed).not.toHaveBeenCalled();
  });

  it.each<[string, (t: Awaited<ReturnType<typeof setup>>) => void]>([
    ['the vector is refused', ({ embedder }) => void (embedder.failing = true)],
    ['the vector call throws', ({ embed }) => void embed.mockRejectedValue(new Error(SAID))],
    ['the vector is late', ({ embed }) => void embed.mockReturnValue(new Promise(() => undefined))],
    [
      'the search fails',
      ({ memories }) => void jest.spyOn(memories, 'search').mockRejectedValue(new Error(SAID)),
    ],
    [
      'the search is late',
      ({ memories }) =>
        void jest.spyOn(memories, 'search').mockReturnValue(new Promise(() => undefined)),
    ],
  ])('goes on without memories when %s (FR-011)', async (_, breakIt) => {
    const t = await setup();
    breakIt(t);
    const started = performance.now();
    expect((await t.run()).memories).toEqual([]);
    expect(performance.now() - started).toBeLessThan(LIMIT_MS * 10);
    expect(t.next).toHaveBeenCalledTimes(1);
    expect(t.store.memories.some((m) => m.lastUsedAt)).toBe(false);
    expect(JSON.stringify(logged)).not.toContain('cat');
  });

  it('does not fail the turn when the mark cannot be saved', async () => {
    const { run, memories } = await setup();
    jest.spyOn(memories, 'markUsed').mockRejectedValue(new Error('down'));
    expect((await run()).memories).toHaveLength(2);
  });

  it('does not use a memory deleted between two turns (FR-014)', async () => {
    const { run, memories, cat } = await setup();
    expect((await run()).memories?.map((m) => m.id)).toContain(cat);
    await memories.delete(USER, cat);
    expect((await run()).memories?.map((m) => m.id)).not.toContain(cat);
  });
});
