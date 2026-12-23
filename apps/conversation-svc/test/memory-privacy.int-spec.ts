import { randomUUID } from 'node:crypto';

import { createEnvelope, ROUTING_KEYS } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import type { FactExtractor } from '../src/memory/fact-extractor';
import { FakeTextEmbedder } from '../src/memory/fake-text-embedder';
import { PrismaMemoryRepository } from '../src/memory/memory.repository';
import { MemoryWorker } from '../src/memory/memory.worker';
import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { ConversationModeRegistry } from '../src/modes/mode.registry';
import { PrismaLearnerDataRepository } from '../src/persistence/learner-data.repository';
import { PrismaMessageRepository } from '../src/persistence/message.repository';
import { PrismaMistakeRepository } from '../src/persistence/mistake.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionRepository } from '../src/persistence/session.repository';

import { FakeClock } from './support/fake-clock';

// T037 (feature 016, FR-016, FR-017, SC-009): two learners through every query of this feature, and
// nothing left after an account is deleted. CONVERSATION_DB_TEST_URL is required.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

const RULE = 'past simple for finished actions';
const FACT = 'Studies nursing';
const NOW = new Date('2026-12-23T10:00:00.000Z');

describe('memories and past mistakes of two learners', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const messages = new PrismaMessageRepository(prisma);
  const memories = new PrismaMemoryRepository(prisma);
  const mistakes = new PrismaMistakeRepository(prisma);
  const eraser = new PrismaLearnerDataRepository(prisma);
  const embedder = new FakeTextEmbedder();
  let anna: Awaited<ReturnType<typeof learner>>;
  let binh: Awaited<ReturnType<typeof learner>>;

  async function talk(userId: string) {
    const { id: sessionId } = await sessions.create({
      userId,
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@18',
    });
    const said = [];
    for (const content of ['I study nursing.', 'Last week I meet my friend.', 'See you.']) {
      said.push(
        await messages.append(sessionId, { author: 'learner', content, state: 'complete' }),
      );
    }
    return { sessionId, messageId: said[0]?.id as string };
  }

  /** One learner with the same memory and the same mistake as every other one. */
  async function learner() {
    const userId = randomUUID();
    const { sessionId, messageId } = await talk(userId);
    const [vector] = (await embedder.embed([FACT])) ?? [];
    await memories.saveForSession(
      userId,
      sessionId,
      [
        {
          action: 'new',
          kind: 'work_study',
          text: FACT,
          embedding: vector as number[],
          sourceMessageId: messageId,
          saidAt: NOW,
        },
      ],
      NOW,
    );
    const [mistake] = await mistakes.saveAll([
      {
        sessionId,
        messageId,
        position: 0,
        kind: 'grammar',
        category: 'tense',
        changesMeaning: true,
        wrong: 'meet',
        corrected: 'Last week I met my friend.',
        natural: 'I met a friend last week.',
        explanationVi: 'Dùng quá khứ đơn.',
        mode: 'balanced',
        cardShown: true,
        rule: RULE,
      },
    ]);
    const [memory] = await memories.list(userId);
    return {
      userId,
      sessionId,
      vector: vector as number[],
      memoryId: memory?.id as string,
      mistakeId: mistake?.id as string,
    };
  }
  /** Everything this feature can read for a learner, from a session that is not one of the two. */
  const seenBy = async ({ userId, vector }: Awaited<ReturnType<typeof learner>>) => ({
    memories: [
      ...(await memories.list(userId)),
      ...(await memories.search(userId, vector, 100)),
      await memories.longestUnused(userId),
    ].map((memory) => memory?.id),
    rules: await mistakes.earlierRules(userId, randomUUID()),
    mistakes: [...(await mistakes.findSameRule(userId, randomUUID(), [RULE])).values()].map(
      (mistake) => mistake.id,
    ),
  });
  const rowsOf = async (userId: string) => ({
    memories: await prisma.memory.count({ where: { userId } }),
    mistakes: await prisma.mistake.count({ where: { session: { userId } } }),
  });

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    anna = await learner();
    binh = await learner();
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    for (const { userId } of [anna, binh]) await eraser.deleteAllOf(userId);
  });
  afterAll(() => prisma.$disconnect());

  it('each sees only their own, although both said the same', async () => {
    for (const { memoryId, mistakeId, ...one } of [anna, binh]) {
      expect(await seenBy({ ...one, memoryId, mistakeId })).toEqual({
        memories: [memoryId, memoryId, memoryId],
        rules: [RULE],
        mistakes: [mistakeId],
      });
    }
  });

  it('nobody can change, delete or open what belongs to the other', async () => {
    expect(await memories.delete(binh.userId, anna.memoryId)).toBe(false);
    await memories.markUsed(binh.userId, [anna.memoryId], NOW);
    const taken = await memories.saveForSession(binh.userId, anna.sessionId, [], NOW);
    expect(taken).toBe(false);
    const { sessionId, messageId } = await talk(binh.userId);
    const change = { existingId: anna.memoryId, sourceMessageId: messageId, saidAt: new Date() };
    await memories.saveForSession(
      binh.userId,
      sessionId,
      [
        { action: 'repeat', ...change },
        { action: 'replace', ...change, kind: 'other', text: 'Likes tea', embedding: null },
      ],
      NOW,
    );
    expect(await prisma.memory.findUnique({ where: { id: anna.memoryId } })).toMatchObject({
      text: FACT,
      lastSeenAt: NOW,
      lastUsedAt: null,
    });
    expect(await mistakes.listBySession(binh.userId, anna.sessionId)).toEqual([]);
    expect(await mistakes.dismiss(binh.userId, anna.sessionId, anna.mistakeId, NOW)).toBe(false);
  });

  it('a deleted account leaves no memory, vector, mistake or rule; the other learner keeps theirs', async () => {
    await eraser.deleteAllOf(anna.userId);
    expect(await rowsOf(anna.userId)).toEqual({ memories: 0, mistakes: 0 });
    expect(await prisma.memory.findUnique({ where: { id: anna.memoryId } })).toBeNull();
    expect(await prisma.mistake.findUnique({ where: { id: anna.mistakeId } })).toBeNull();
    expect(await seenBy(anna)).toEqual({ memories: [undefined], rules: [], mistakes: [] });
    expect(await rowsOf(binh.userId)).toEqual({ memories: 1, mistakes: 1 });
  });

  it('a worker that finishes after the account was deleted adds nothing', async () => {
    const { sessionId, messageId } = await talk(anna.userId);
    const extract = jest.fn(async () => {
      await eraser.deleteAllOf(anna.userId);
      return [
        {
          action: 'new',
          kind: 'interest',
          text: 'Likes tea',
          sourceMessageId: messageId,
          saidAt: NOW,
        },
      ];
    });
    const worker = new MemoryWorker(
      sessions,
      messages,
      { profile: () => Promise.resolve({ memoryEnabled: true }) } as never,
      memories,
      { extract } as unknown as FactExtractor,
      embedder,
      new ConversationModeRegistry([new FreeTalkMode()]),
      new FakeClock(),
      0,
    );
    const { userId } = anna;
    const payload = { userId, sessionId, mode: 'free', durationSec: 60, turnCount: 3 } as const;
    await worker.onSessionEnded(createEnvelope(ROUTING_KEYS.SESSION_ENDED, payload));
    expect(extract).toHaveBeenCalledTimes(1);
    expect(await rowsOf(anna.userId)).toEqual({ memories: 0, mistakes: 0 });
  });
});
