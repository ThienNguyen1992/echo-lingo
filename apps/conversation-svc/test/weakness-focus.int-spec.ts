import { randomUUID } from 'node:crypto';

import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionRepository } from '../src/persistence/session.repository';

// T003 (feature 014): ràng buộc CHECK trên cột sessions.weakness_focus (migration 0013_weakness_focus).
// CONVERSATION_DB_TEST_URL được nạp khi chạy `npm run test:int -- weakness`.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

describe('sessions.weakness_focus check constraint (0013_weakness_focus)', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const created: string[] = [];

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  });

  async function makeSession() {
    const userId = randomUUID();
    const session = await sessions.create({
      userId,
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@14',
    });
    created.push(session.id);
    return { userId, sessionId: session.id };
  }

  it('defaults to null and accepts arrays of 1 or 2 elements', async () => {
    const { userId, sessionId } = await makeSession();
    expect((await sessions.findOwned(sessionId, userId))?.weaknessFocus).toBeNull();

    await prisma.session.update({ where: { id: sessionId }, data: { weaknessFocus: ['tense'] } });
    expect((await sessions.findOwned(sessionId, userId))?.weaknessFocus).toEqual(['tense']);

    await prisma.session.update({
      where: { id: sessionId },
      data: { weaknessFocus: ['tense', 'article'] },
    });
    expect((await sessions.findOwned(sessionId, userId))?.weaknessFocus).toEqual([
      'tense',
      'article',
    ]);
  });

  it('rejects a 0-element array, a 3-element array, and non-array JSON', async () => {
    const { sessionId } = await makeSession();

    await expect(
      prisma.session.update({ where: { id: sessionId }, data: { weaknessFocus: [] } }),
    ).rejects.toThrow();

    await expect(
      prisma.session.update({
        where: { id: sessionId },
        data: { weaknessFocus: ['tense', 'article', 'preposition'] },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.session.update({
        where: { id: sessionId },
        data: { weaknessFocus: { key: 'tense' } },
      }),
    ).rejects.toThrow();
  });

  // T019: the same query as the in-memory fake, on the real JSON column.
  it('findRecentPractice skips sessions without a focus, ended, older or of another learner', async () => {
    const userId = randomUUID();
    const startedAt = new Date('2026-12-22T08:00:00.000Z');
    const make = async (weaknessFocus?: ['tense']) => {
      const session = await sessions.create({
        userId,
        mode: 'free',
        cefrLevel: 'B1',
        promptVersion: 'free@15',
        startedAt,
        weaknessFocus,
      });
      created.push(session.id);
      return session;
    };
    await make();
    expect(await sessions.findRecentPractice(userId, startedAt)).toBeNull();

    const practice = await make(['tense']);
    expect(practice.weaknessFocus).toEqual(['tense']);
    expect((await sessions.findRecentPractice(userId, startedAt))?.id).toBe(practice.id);
    expect(await sessions.findRecentPractice(randomUUID(), startedAt)).toBeNull();
    const later = new Date(startedAt.getTime() + 1);
    expect(await sessions.findRecentPractice(userId, later)).toBeNull();

    await prisma.session.update({
      where: { id: practice.id },
      data: { status: 'ended', endedAt: later, durationSec: 0 },
    });
    expect(await sessions.findRecentPractice(userId, startedAt)).toBeNull();
  });
});
