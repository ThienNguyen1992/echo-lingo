import { randomUUID } from 'node:crypto';

import { MAX_MEMORIES } from '@echo-lingo/contracts';

import { FakeTextEmbedder } from '../src/memory/fake-text-embedder';
import { PrismaMemoryRepository } from '../src/memory/memory.repository';
import type { MemoryChange } from '../src/memory/memory.repository';
import { PrismaLearnerDataRepository } from '../src/persistence/learner-data.repository';
import { PrismaMessageRepository } from '../src/persistence/message.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionRepository } from '../src/persistence/session.repository';

// T018 (feature 016): memories and their vectors in a real, migrated conversation_db with pgvector
// (`npm run test:int --workspace=conversation-svc`). CONVERSATION_DB_TEST_URL is required.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

const NOW = new Date('2026-12-23T10:00:00.000Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe('memory repository on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const messages = new PrismaMessageRepository(prisma);
  const memories = new PrismaMemoryRepository(prisma);
  const embedder = new FakeTextEmbedder();
  const created: string[] = [];

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  });

  const vector = async (text: string) => (await embedder.embed([text]))?.[0] ?? [];

  async function talk(userId: string, content = 'I study nursing.') {
    const session = await sessions.create({
      userId,
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@2',
    });
    created.push(session.id);
    const message = await messages.append(session.id, {
      author: 'learner',
      content,
      state: 'complete',
    });
    return { sessionId: session.id, sourceMessageId: message.id };
  }

  /** Saves `texts` as new memories of one new session, said one minute after the other. */
  async function remember(userId: string, texts: string[], from = 0) {
    const { sessionId, sourceMessageId } = await talk(userId);
    const changes: MemoryChange[] = [];
    for (const [i, text] of texts.entries()) {
      const embedding = await vector(text);
      const saidAt = at(from + i);
      changes.push({ action: 'new', kind: 'other', text, embedding, sourceMessageId, saidAt });
    }
    await memories.saveForSession(userId, sessionId, changes, NOW);
    return memories.list(userId);
  }

  it('lists the memories, the one said last first, with the sentence they came from', async () => {
    const userId = randomUUID();
    const list = await remember(userId, ['Studies nursing', 'Likes football']);
    expect(list.map((m) => m.text)).toEqual(['Likes football', 'Studies nursing']);
    expect(list[1]).toMatchObject({ kind: 'other', source: 'I study nursing.', lastSeenAt: NOW });
  });

  it('finds the closest first and at most the number asked for', async () => {
    const userId = randomUUID();
    await remember(userId, ['Likes football', 'Studies nursing', 'Plays football with a brother']);
    const found = await memories.search(userId, await vector('likes football'), 2);
    expect(found.map((m) => m.text)).toEqual(['Likes football', 'Plays football with a brother']);
    expect(found[0]?.lastSeenAt).toEqual(NOW);
  });

  it('offers for an opener the one unused the longest, never used first (FR-009)', async () => {
    const [userId, other] = [randomUUID(), randomUUID()];
    const list = await remember(userId, ['Oldest', 'Middle', 'Newest']);
    const [theirs] = await remember(other, ['Theirs']);
    const offered: (string | undefined)[] = [];
    for (let i = 1; i <= 4; i += 1) {
      const memory = await memories.longestUnused(userId);
      offered.push(memory?.text);
      // Another learner's id changes nothing.
      await memories.markUsed(userId, [memory?.id ?? '', theirs?.id ?? ''], at(i));
    }
    expect(offered).toEqual(['Newest', 'Middle', 'Oldest', 'Newest']);
    expect(list).toHaveLength(3);
    const row = await prisma.memory.findUnique({ where: { id: theirs?.id ?? '' } });
    expect(row?.lastUsedAt).toBeNull();
    await expect(memories.longestUnused(randomUUID())).resolves.toBeNull();
  });

  it("never finds, lists, changes or deletes another learner's memories", async () => {
    const [owner, other] = [randomUUID(), randomUUID()];
    const [memory] = await remember(owner, ['Likes football']);
    const existingId = memory?.id ?? '';
    expect(await memories.search(other, await vector('Likes football'), 3)).toEqual([]);
    expect(await memories.list(other)).toEqual([]);
    expect(await memories.delete(other, existingId)).toBe(false);

    const { sessionId, sourceMessageId } = await talk(other);
    const base = { existingId, sourceMessageId, saidAt: at(60) };
    const replace = {
      ...base,
      action: 'replace',
      kind: 'other',
      text: 'x',
      embedding: null,
    } as const;
    await memories.saveForSession(other, sessionId, [{ ...base, action: 'repeat' }, replace], NOW);
    expect(await memories.list(owner)).toEqual([memory]);
  });

  it('saves a session once: a second delivery cannot bring a deleted memory back', async () => {
    const userId = randomUUID();
    const { sessionId, sourceMessageId } = await talk(userId);
    const change: MemoryChange = {
      action: 'new',
      kind: 'goal',
      text: 'Wants IELTS 7',
      embedding: null,
      sourceMessageId,
      saidAt: NOW,
    };
    expect(await memories.saveForSession(userId, sessionId, [change], NOW)).toBe(true);
    const [memory] = await memories.list(userId);
    expect(await memories.delete(userId, memory?.id ?? '')).toBe(true);
    expect(await memories.saveForSession(userId, sessionId, [change], NOW)).toBe(false);
    expect(await memories.list(userId)).toEqual([]);
  });

  it('refuses the session of another learner and one that is gone', async () => {
    const { sessionId } = await talk(randomUUID());
    expect(await memories.saveForSession(randomUUID(), sessionId, [], NOW)).toBe(false);
    expect(await memories.saveForSession(randomUUID(), randomUUID(), [], NOW)).toBe(false);
  });

  it('moves a repeated memory to the new sentence, and never back in time', async () => {
    const userId = randomUUID();
    const [memory] = await remember(userId, ['Studies nursing']);
    const existingId = memory?.id ?? '';
    for (const [minutes, content] of [
      [30, 'Nursing school is hard.'],
      [10, 'An older sentence.'],
    ] as const) {
      const { sessionId, sourceMessageId } = await talk(userId, content);
      const change = {
        action: 'repeat',
        existingId,
        sourceMessageId,
        saidAt: at(minutes),
      } as const;
      await memories.saveForSession(userId, sessionId, [change], NOW);
    }
    expect(await memories.list(userId)).toEqual([
      expect.objectContaining({
        id: existingId,
        text: 'Studies nursing',
        source: 'Nursing school is hard.',
        lastSeenAt: at(30),
      }),
    ]);
  });

  it('replaces an outdated memory', async () => {
    const userId = randomUUID();
    const [memory] = await remember(userId, ['Lives in Hue']);
    const { sessionId, sourceMessageId } = await talk(userId);
    const text = 'Lives in Da Nang';
    const change: MemoryChange = {
      action: 'replace',
      existingId: memory?.id ?? '',
      kind: 'other',
      text,
      embedding: await vector(text),
      sourceMessageId,
      saidAt: at(5),
    };
    await memories.saveForSession(userId, sessionId, [change], NOW);
    expect((await memories.list(userId)).map((m) => m.text)).toEqual([text]);
  });

  it('lists a memory without a vector but does not search it', async () => {
    const userId = randomUUID();
    const { sessionId, sourceMessageId } = await talk(userId);
    const text = 'Likes tea';
    const change = { action: 'new', kind: 'interest', text, embedding: null } as const;
    const changes = [{ ...change, sourceMessageId, saidAt: NOW }];
    await memories.saveForSession(userId, sessionId, changes, NOW);
    expect(await memories.list(userId)).toHaveLength(1);
    expect(await memories.search(userId, await vector(text), 3)).toEqual([]);
  });

  it('says which sessions are done and fills in a missing vector (research R10)', async () => {
    const userId = randomUUID();
    const { sessionId, sourceMessageId } = await talk(userId);
    await expect(memories.isDone(sessionId)).resolves.toBe(false);
    const fact = { action: 'new', kind: 'other', text: 'Plays chess', embedding: null } as const;
    await memories.saveForSession(
      userId,
      sessionId,
      [{ ...fact, sourceMessageId, saidAt: NOW }],
      NOW,
    );
    await expect(memories.isDone(sessionId)).resolves.toBe(true);

    const id = (await memories.list(userId))[0]?.id ?? '';
    await expect(memories.withoutVector(1000)).resolves.toContainEqual({ id, text: 'Plays chess' });
    await memories.setVector(id, await vector('Plays chess'));
    await expect(memories.withoutVector(1000)).resolves.not.toContainEqual(
      expect.objectContaining({ id }),
    );
    await expect(memories.search(userId, await vector('chess'), 3)).resolves.toMatchObject([
      { id },
    ]);
  });

  it('over the limit, the memory longest not said or used goes', async () => {
    const userId = randomUUID();
    const texts = Array.from({ length: MAX_MEMORIES }, (_, i) => `Fact ${i}`);
    const list = await remember(userId, texts);
    // The oldest was given to the partner lately, so the second oldest goes.
    await prisma.memory.update({
      where: { id: list.at(-1)?.id ?? '' },
      data: { lastUsedAt: at(500) },
    });
    const after = (await remember(userId, ['Fact new'], 400)).map((m) => m.text);
    expect(after).toHaveLength(MAX_MEMORIES);
    expect(after).toEqual(expect.arrayContaining(['Fact new', 'Fact 0', 'Fact 2']));
    expect(after).not.toContain('Fact 1');
  });

  it('goes with the account, and a late save adds nothing (FR-028)', async () => {
    const userId = randomUUID();
    await remember(userId, ['Likes football']);
    const { sessionId } = await talk(userId);
    await new PrismaLearnerDataRepository(prisma).deleteAllOf(userId);
    expect(await memories.saveForSession(userId, sessionId, [], NOW)).toBe(false);
    expect(await prisma.memory.count({ where: { userId } })).toBe(0);
  });
});
