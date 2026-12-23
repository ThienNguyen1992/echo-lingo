import { randomUUID } from 'node:crypto';

import type { MistakeCategory } from '@echo-lingo/contracts';

import { PrismaMessageRepository } from '../src/persistence/message.repository';
import { PrismaMistakeRepository } from '../src/persistence/mistake.repository';
import type { NewMistake } from '../src/persistence/mistake.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionRepository } from '../src/persistence/session.repository';

// T010 (feature 012): the Prisma adapter against a real, migrated conversation_db
// (`npm run test:int --workspace=conversation-svc`). CONVERSATION_DB_TEST_URL is required.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

describe('mistake repository on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const messages = new PrismaMessageRepository(prisma);
  const mistakes = new PrismaMistakeRepository(prisma);
  const created: string[] = [];

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  });

  /** A session with `count` learner messages (seq 1..count, the opener is not needed here). */
  async function setup(count = 2, userId: string = randomUUID()) {
    const session = await sessions.create({
      userId,
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@2',
    });
    created.push(session.id);
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const message = await messages.append(session.id, {
        author: 'learner',
        content: `message ${i}`,
        state: 'complete',
      });
      ids.push(message.id);
    }
    return { userId, sessionId: session.id, messageIds: ids };
  }

  const mistake = (
    sessionId: string,
    messageId: string,
    position: number,
    extra: Partial<NewMistake> = {},
  ): NewMistake => ({
    sessionId,
    messageId,
    position,
    kind: 'grammar',
    category: 'tense',
    changesMeaning: false,
    wrong: 'I go',
    corrected: 'Yesterday I went there.',
    natural: 'I went there yesterday.',
    explanationVi: 'Dùng quá khứ đơn.',
    mode: 'balanced',
    cardShown: false,
    ...extra,
  });

  it('saves mistakes and lists them by message then position', async () => {
    const { userId, sessionId, messageIds } = await setup();
    const [first, second] = messageIds as [string, string];
    await mistakes.saveAll([
      mistake(sessionId, second, 0, { wrong: 'c' }),
      mistake(sessionId, first, 1, { wrong: 'b' }),
      mistake(sessionId, first, 0, { wrong: 'a' }),
    ]);
    const list = await mistakes.listBySession(userId, sessionId);
    expect(list.map((m) => m.wrong)).toEqual(['a', 'b', 'c']);
    expect(list[0]).toMatchObject({ dismissedAt: null, cardShown: false, mode: 'balanced' });
  });

  it('skips a (message, position) pair that already exists, so a retried turn adds nothing', async () => {
    const { userId, sessionId, messageIds } = await setup(1);
    const messageId = messageIds[0] as string;
    const first = await mistakes.saveAll([mistake(sessionId, messageId, 0)]);
    const again = await mistakes.saveAll([
      mistake(sessionId, messageId, 0),
      mistake(sessionId, messageId, 1),
    ]);
    expect(first).toHaveLength(1);
    expect(again.map((m) => m.position)).toEqual([1]);
    expect(await mistakes.listBySession(userId, sessionId)).toHaveLength(2);
  });

  it('refuses a text outside the limits of data-model.md (check rules)', async () => {
    const { sessionId, messageIds } = await setup(1);
    const messageId = messageIds[0] as string;
    await expect(
      mistakes.saveAll([mistake(sessionId, messageId, 0, { wrong: '' })]),
    ).rejects.toThrow();
    await expect(
      mistakes.saveAll([mistake(sessionId, messageId, 0, { explanationVi: 'a'.repeat(401) })]),
    ).rejects.toThrow();
    await expect(mistakes.saveAll([mistake(sessionId, messageId, -1)])).rejects.toThrow();
  });

  it("never shows a learner another learner's mistakes", async () => {
    const mine = await setup(1);
    const other = await setup(1);
    await mistakes.saveAll([mistake(mine.sessionId, mine.messageIds[0] as string, 0)]);
    expect(await mistakes.listBySession(other.userId, mine.sessionId)).toEqual([]);
    const id = (await mistakes.listBySession(mine.userId, mine.sessionId))[0]?.id as string;
    expect(await mistakes.dismiss(other.userId, mine.sessionId, id, new Date())).toBe(false);
    expect((await mistakes.listBySession(mine.userId, mine.sessionId))[0]?.dismissedAt).toBeNull();
  });

  it('returns only the cards shown, by message', async () => {
    const { sessionId, messageIds } = await setup();
    const [first, second] = messageIds as [string, string];
    await mistakes.saveAll([
      mistake(sessionId, first, 0, { cardShown: true }),
      mistake(sessionId, first, 1),
      mistake(sessionId, second, 0),
    ]);
    const cards = await mistakes.cardsOfMessages([first, second]);
    expect(cards.get(first)?.map((m) => m.position)).toEqual([0]);
    expect(cards.has(second)).toBe(false);
    expect((await mistakes.cardsOfMessages([])).size).toBe(0);
  });

  it('counts the categories of earlier messages, without dismissed mistakes', async () => {
    const { userId, sessionId, messageIds } = await setup(3);
    const [first, second, third] = messageIds as [string, string, string];
    await mistakes.saveAll([
      mistake(sessionId, first, 0, { category: 'tense' }),
      mistake(sessionId, first, 1, { category: 'article' }),
      mistake(sessionId, second, 0, { category: 'tense' }),
      mistake(sessionId, third, 0, { category: 'tense' }),
    ]);
    const seqs = await prisma.message.findMany({
      where: { sessionId },
      orderBy: { seq: 'asc' },
      select: { seq: true },
    });
    const thirdSeq = seqs[2]?.seq as number;
    const count = async (): Promise<Record<string, number>> =>
      Object.fromEntries(await mistakes.countCategoriesBefore(sessionId, thirdSeq));
    expect(await count()).toEqual({ tense: 2, article: 1 });
    const list = await mistakes.listBySession(userId, sessionId);
    const dismissed = list.find((m) => m.messageId === first && m.category === 'tense');
    await mistakes.dismiss(userId, sessionId, dismissed?.id as string, new Date());
    expect(await count()).toEqual({ tense: 1, article: 1 });
    const none = await mistakes.countCategoriesBefore(sessionId, 1);
    expect(none.size).toBe(0 as number);
    expect([...none.keys()] as MistakeCategory[]).toEqual([]);
  });

  it('dismisses once: the first time stays, a second call is also fine, an unknown id is false', async () => {
    const { userId, sessionId, messageIds } = await setup(1);
    await mistakes.saveAll([mistake(sessionId, messageIds[0] as string, 0)]);
    const id = (await mistakes.listBySession(userId, sessionId))[0]?.id as string;
    const first = new Date('2026-12-15T10:00:00.000Z');
    expect(await mistakes.dismiss(userId, sessionId, id, first)).toBe(true);
    expect(
      await mistakes.dismiss(userId, sessionId, id, new Date('2026-12-16T10:00:00.000Z')),
    ).toBe(true);
    expect((await mistakes.listBySession(userId, sessionId))[0]?.dismissedAt).toEqual(first);
    expect(await mistakes.dismiss(userId, sessionId, randomUUID(), first)).toBe(false);
  });

  // T033 (feature 016): FR-019, FR-024.
  describe('mistakes of the same rule in earlier sessions', () => {
    const PAST = 'past simple for finished actions';
    /** A new session of `userId` with one mistake of `rule`; its message is `message 0`. */
    async function past(userId: string, rule: string | null, corrected = 'x') {
      const { sessionId, messageIds } = await setup(1, userId);
      const row = mistake(sessionId, messageIds[0] as string, 0, { rule, corrected });
      const [saved] = await mistakes.saveAll([row]);
      return { sessionId, id: saved?.id as string };
    }

    it("lists the learner's different rules, latest first, without this session's", async () => {
      const userId = randomUUID();
      await past(userId, PAST);
      await past(userId, 'an before a vowel sound');
      await past(userId, PAST);
      await past(userId, null);
      const dismissed = await past(userId, 'dismissed rule');
      await mistakes.dismiss(userId, dismissed.sessionId, dismissed.id, new Date());
      await past(randomUUID(), 'rule of someone else');
      const now = await past(userId, 'rule of this session');
      expect(await mistakes.earlierRules(userId, now.sessionId)).toEqual([
        PAST,
        'an before a vowel sound',
      ]);
    });

    it('gives at most 40 rules', async () => {
      const userId = randomUUID();
      const { sessionId, messageIds } = await setup(1, userId);
      await mistakes.saveAll(
        Array.from({ length: 45 }, (_, i) =>
          mistake(sessionId, messageIds[0] as string, i, { rule: `rule ${i}` }),
        ),
      );
      expect(await mistakes.earlierRules(userId, randomUUID())).toHaveLength(40);
    });

    it('finds the latest mistake of each rule, never of another learner or this session', async () => {
      const userId = randomUUID();
      await past(userId, PAST, 'oldest');
      const latest = await past(userId, PAST, 'latest');
      const dismissed = await past(userId, PAST, 'dismissed');
      await mistakes.dismiss(userId, dismissed.sessionId, dismissed.id, new Date());
      await past(randomUUID(), PAST, 'someone else');
      const now = await past(userId, PAST, 'this session');
      const found = await mistakes.findSameRule(userId, now.sessionId, [PAST, 'never broken']);
      expect([...found.keys()]).toEqual([PAST]);
      expect(found.get(PAST)).toMatchObject({
        id: latest.id,
        corrected: 'latest',
        message: { content: 'message 0' },
      });
      expect((await mistakes.findSameRule(userId, now.sessionId, [])).size).toBe(0);
    });

    it('reads the chosen one with the list and the cards; its deletion only removes the link', async () => {
      const userId = randomUUID();
      const before = await past(userId, PAST, 'before');
      const { sessionId, messageIds } = await setup(1, userId);
      const messageId = messageIds[0] as string;
      await mistakes.saveAll([
        mistake(sessionId, messageId, 0, {
          rule: PAST,
          similarMistakeId: before.id,
          cardShown: true,
        }),
      ]);
      const read = async () => [
        (await mistakes.listBySession(userId, sessionId))[0]?.similarMistake?.id,
        (await mistakes.cardsOfMessages([messageId])).get(messageId)?.[0]?.similarMistake?.id,
      ];
      expect(await read()).toEqual([before.id, before.id]);
      await prisma.session.delete({ where: { id: before.sessionId } });
      expect(await read()).toEqual([undefined, undefined]);
    });
  });

  it('removes the mistakes with their session', async () => {
    const { sessionId, messageIds } = await setup(1);
    await mistakes.saveAll([mistake(sessionId, messageIds[0] as string, 0)]);
    await prisma.session.delete({ where: { id: sessionId } });
    expect(await prisma.mistake.count({ where: { sessionId } })).toBe(0);
  });

  it('removes the mistakes of one deleted message', async () => {
    const { sessionId, messageIds } = await setup(2);
    const [first, second] = messageIds as [string, string];
    await mistakes.saveAll([mistake(sessionId, first, 0), mistake(sessionId, second, 0)]);
    await prisma.message.delete({ where: { id: first } });
    expect(await prisma.mistake.count({ where: { sessionId } })).toBe(1);
  });
});
