import { randomUUID } from 'node:crypto';

import { createEnvelope, EVENTS_DLX, ROUTING_KEYS } from '@echo-lingo/contracts';
import type { ConversationMode } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import { FakeStructuredLlm } from '../src/llm/fake-structured.llm';
import { LlmError } from '../src/llm/llm-provider';
import { FactExtractor } from '../src/memory/fact-extractor';
import { FakeTextEmbedder } from '../src/memory/fake-text-embedder';
import { MEMORY_QUEUE, MemoryWorker } from '../src/memory/memory.worker';
import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { ImageTalkMode } from '../src/modes/image-talk.mode';
import { LibraryTopicMode } from '../src/modes/library-topic.mode';
import { ConversationModeRegistry } from '../src/modes/mode.registry';
import { OwnTopicMode } from '../src/modes/own-topic.mode';
import { PromptBundle } from '../src/prompts/prompt-bundle';
import { REPORT_QUEUE } from '../src/reports/report.worker';

import { FakeClock } from './support/fake-clock';
import {
  InMemoryMemoryRepository,
  InMemoryMessageRepository,
  InMemorySessionRepository,
  InMemoryStore,
} from './support/in-memory-repositories';
import { FakeLearnerProfileClient } from './support/test-app';

// T021 (feature 016): remembering after a session (FR-004, FR-007, FR-018, research R5, R10).

const USER = randomUUID();
const LINES = ['I like green tea.', 'It rains today.', 'See you soon.'];

function setup() {
  const store = new InMemoryStore();
  const llm = new FakeStructuredLlm();
  const embedder = new FakeTextEmbedder();
  const learners = new FakeLearnerProfileClient();
  learners.memoryEnabled = true;
  const sessions = new InMemorySessionRepository(store);
  const messages = new InMemoryMessageRepository(store);
  const memories = new InMemoryMemoryRepository(store);
  const worker = new MemoryWorker(
    sessions,
    messages,
    learners as never,
    memories,
    new FactExtractor(llm, PromptBundle.load(), { TOPIC_GENERATION_TIMEOUT_MS: 5000 }),
    embedder,
    new ConversationModeRegistry([
      new FreeTalkMode(),
      new ImageTalkMode(),
      new LibraryTopicMode(),
      new OwnTopicMode(),
    ]),
    new FakeClock(),
    0,
  );

  async function talk(lines = LINES, mode: ConversationMode = 'free') {
    const session = await sessions.create({
      userId: USER,
      mode,
      cefrLevel: 'B1',
      promptVersion: 'free@17',
    });
    for (const content of lines) {
      await messages.append(session.id, { author: 'learner', content, state: 'complete' });
      await messages.append(session.id, {
        author: 'partner',
        content: 'I like football.',
        state: 'complete',
      });
    }
    return session.id;
  }
  const end = (sessionId: string) =>
    worker.onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId: USER,
        sessionId,
        mode: 'free',
        durationSec: 60,
        turnCount: 3,
      }),
    );
  return { store, llm, embedder, learners, memories, worker, talk, end };
}

describe('MemoryWorker', () => {
  let logged: unknown[][];
  beforeEach(() => {
    logged = [];
    for (const level of ['log', 'warn'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: unknown[]) => void logged.push(args));
    }
  });
  afterEach(() => jest.restoreAllMocks());

  it('reads the event from its own queue, so the report never waits for it (FR-007)', () => {
    const { value } = Object.getOwnPropertyDescriptor(MemoryWorker.prototype, 'onSessionEnded') as {
      value: object;
    };
    const meta = JSON.stringify(
      Reflect.getMetadataKeys(value).map((k) => Reflect.getMetadata(k, value) as unknown),
    );
    expect(MEMORY_QUEUE).not.toBe(REPORT_QUEUE);
    expect(meta).toContain(MEMORY_QUEUE);
    expect(meta).toContain(ROUTING_KEYS.SESSION_ENDED);
    expect(meta).toContain(EVENTS_DLX);
  });

  it.each(['free', 'image'] as const)('remembers what a %s talk told', async (mode) => {
    const { store, llm, talk, end } = setup();
    const sessionId = await talk(LINES, mode);
    await end(sessionId);
    expect(store.memories).toMatchObject([
      { userId: USER, sessionId, text: 'Likes green tea', source: 'I like green tea.' },
    ]);
    expect(store.memories[0]?.embedding).toHaveLength(384);
    expect(llm.requests[0]?.input).not.toContain('football');
  });

  it('skips a topic, a short talk, a learner with memory off and an unknown session', async () => {
    const { store, llm, learners, talk, end } = setup();
    await end(await talk(LINES, 'topic'));
    await end(await talk(LINES.slice(1)));
    await end(randomUUID());
    learners.memoryEnabled = false;
    await end(await talk());
    expect(llm.requests).toEqual([]);
    expect(store.memories).toEqual([]);
  });

  it('does a session once, also when it had nothing to remember or the memory was deleted', async () => {
    const { store, llm, memories, talk, end } = setup();
    const empty = await talk(LINES.slice(1).concat('Bye.'));
    const full = await talk();
    for (const sessionId of [empty, full]) await end(sessionId);
    await memories.delete(USER, store.memories[0]?.id ?? '');
    for (const sessionId of [empty, full]) await end(sessionId);
    expect(llm.requests).toHaveLength(2);
    expect(store.memories).toEqual([]);
  });

  it('tries again after a failure, 3 times in all, then gives the event up', async () => {
    const { store, llm, talk, end } = setup();
    const sessionId = await talk();
    const answer = jest.spyOn(llm, 'generateObject');
    answer.mockRejectedValueOnce(new LlmError('rate_limited', 'wait'));
    await end(sessionId);
    expect(store.memories).toHaveLength(1);

    answer.mockClear().mockRejectedValue(new Error('down'));
    await expect(end(await talk())).rejects.toThrow('down');
    expect(answer).toHaveBeenCalledTimes(3);

    answer.mockClear().mockRejectedValue(new LlmError('blocked', 'refused'));
    await expect(end(await talk())).rejects.toThrow('refused');
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it('keeps a memory without a vector and makes the vector after the next session', async () => {
    const { store, embedder, talk, end } = setup();
    embedder.failing = true;
    await end(await talk());
    expect(store.memories).toMatchObject([{ text: 'Likes green tea', embedding: null }]);
    embedder.failing = false;
    await end(await talk(['Hello.']));
    expect(store.memories[0]?.embedding).toHaveLength(384);
  });

  it('makes missing vectors in groups at the start, and a failure there stops nothing', async () => {
    const { store, embedder, memories, worker } = setup();
    const embed = jest.spyOn(embedder, 'embed');
    store.memories = Array.from({ length: 40 }, (_, i) => ({
      id: randomUUID(),
      userId: USER,
      kind: 'other',
      text: `fact ${i}`,
      sessionId: randomUUID(),
      lastSeenAt: new Date(),
      source: '',
      embedding: null,
    }));
    await worker.fillMissing();
    expect(embed.mock.calls.map(([texts]) => texts.length)).toEqual([32, 8]);
    expect(store.memories.every((m) => m.embedding)).toBe(true);

    jest.spyOn(memories, 'withoutVector').mockRejectedValue(new Error('database down'));
    await expect(worker.fillMissing()).resolves.toBeUndefined();
  });

  it('logs no sentence and no memory (FR-018)', async () => {
    const { llm, talk, end } = setup();
    await end(await talk());
    jest.spyOn(llm, 'generateObject').mockRejectedValue(new Error('I like green tea.'));
    await expect(end(await talk())).rejects.toThrow();
    expect(logged.length).toBeGreaterThan(3);
    expect(JSON.stringify(logged)).not.toMatch(/tea|rains/i);
  });
});
