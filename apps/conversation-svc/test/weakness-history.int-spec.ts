import { randomUUID } from 'node:crypto';

import { PrismaMessageRepository } from '../src/persistence/message.repository';
import { PrismaMistakeRepository } from '../src/persistence/mistake.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionReportRepository } from '../src/persistence/session-report.repository';
import { PrismaSessionRepository } from '../src/persistence/session.repository';
import { PrismaWeaknessHistoryRepository } from '../src/weaknesses/weakness-history.repository';

// T006 (feature 014): kiểm tra PrismaWeaknessHistoryRepository trên PostgreSQL thật.
// Nạp CONVERSATION_DB_TEST_URL khi chạy `npm run test:int -- weakness`.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

describe('PrismaWeaknessHistoryRepository on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const messages = new PrismaMessageRepository(prisma);
  const mistakes = new PrismaMistakeRepository(prisma);
  const reports = new PrismaSessionReportRepository(prisma);
  const history = new PrismaWeaknessHistoryRepository(prisma);
  const created: string[] = [];
  const fakeEventIds: string[] = [];

  const NOW = new Date('2026-12-21T12:00:00.000Z');
  const SINCE = new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000);
  const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

  afterAll(async () => {
    // The outbox relay of a running service stops at a row it cannot publish.
    await prisma.outboxEvent.deleteMany({ where: { eventId: { in: fakeEventIds } } });
    await prisma.session.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  });

  async function seedSession({
    userId,
    startedAt,
    ended = true,
    reportStatus = 'ready',
    category = 'tense',
  }: {
    userId: string;
    startedAt: Date;
    ended?: boolean;
    reportStatus?: 'ready' | 'short' | 'unavailable' | null;
    category?: 'tense' | 'article';
  }) {
    const row = await sessions.create({
      userId,
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@14',
      startedAt,
    });
    created.push(row.id);

    const msg = await messages.append(row.id, {
      author: 'learner',
      content: 'I think about this everyday.',
      state: 'complete',
    });

    if (ended) {
      const eventId = randomUUID();
      fakeEventIds.push(eventId);
      await sessions.end(row.id, userId, new Date(startedAt.getTime() + 60_000), (s) => ({
        eventId,
        type: 'session.ended',
        envelope: { sessionId: s.id },
      }));
    }

    if (reportStatus === 'unavailable') {
      await reports.markUnavailable(row.id, 'unavailable');
    } else if (reportStatus === 'ready' || reportStatus === 'short') {
      await reports.upsert({
        sessionId: row.id,
        status: reportStatus,
        summary: 'Tốt.',
        corrections:
          reportStatus === 'ready'
            ? [
                {
                  original: 'I go yesterday',
                  corrected: 'I went yesterday',
                  explanationVi: 'Dùng quá khứ đơn.',
                  type: 'grammar',
                  category,
                },
              ]
            : [],
        vocabulary: [],
        goodPhrases: [],
        reviewItems: [],
        practiceMinutes: 2,
        wordsPerMinute: null,
        fillerCount: 0,
        avgTurnWords: 5,
        avgPronunciationScore: null,
      });
    }

    return { sessionId: row.id, startedAt, messageId: msg.id };
  }

  it('filters out other learners, open sessions, non-ready reports, >30d sessions, and dismissed mistakes', async () => {
    const owner = randomUUID();
    const other = randomUUID();

    const valid = await seedSession({ userId: owner, startedAt: daysAgo(2) });
    await seedSession({
      userId: owner,
      startedAt: daysAgo(1),
      ended: false,
      reportStatus: 'ready',
    });
    await seedSession({ userId: owner, startedAt: daysAgo(3), reportStatus: 'short' });
    await seedSession({ userId: owner, startedAt: daysAgo(4), reportStatus: 'unavailable' });
    await seedSession({ userId: owner, startedAt: daysAgo(5), reportStatus: null });
    await seedSession({ userId: owner, startedAt: daysAgo(31), reportStatus: 'ready' });
    await seedSession({ userId: other, startedAt: daysAgo(1), reportStatus: 'ready' });

    const savedMistakes = await mistakes.saveAll([
      {
        sessionId: valid.sessionId,
        messageId: valid.messageId,
        position: 0,
        kind: 'pronunciation',
        category: 'other',
        changesMeaning: false,
        wrong: ' THINK ',
        corrected: 'I think about this everyday.',
        natural: 'I think about it every day.',
        explanationVi: 'Chú ý âm /θ/.',
        mode: 'accuracy_first',
        cardShown: true,
      },
      {
        sessionId: valid.sessionId,
        messageId: valid.messageId,
        position: 1,
        kind: 'pronunciation',
        category: 'other',
        changesMeaning: false,
        wrong: 'dismissed_word',
        corrected: 'I think about this everyday.',
        natural: 'I think about it every day.',
        explanationVi: 'Đã gạt.',
        mode: 'accuracy_first',
        cardShown: true,
      },
      {
        sessionId: valid.sessionId,
        messageId: valid.messageId,
        position: 2,
        kind: 'grammar',
        category: 'tense',
        changesMeaning: false,
        wrong: 'go',
        corrected: 'went',
        natural: 'went',
        explanationVi: 'Không phải phát âm.',
        mode: 'balanced',
        cardShown: true,
      },
    ]);
    await mistakes.dismiss(owner, valid.sessionId, savedMistakes[1]?.id as string, NOW);

    const rows = await history.load(owner, { since: SINCE, take: 20 });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sessionId).toBe(valid.sessionId);
    expect(rows[0]?.corrections).toHaveLength(1);
    expect(rows[0]?.words).toEqual([
      {
        word: 'think',
        said: 'I think about this everyday.',
        corrected: 'I think about this everyday.',
        explanationVi: 'Chú ý âm /θ/.',
      },
    ]);
  });

  it('returns at most 20 newest-first sessions and excludes sessions at or after `before`', async () => {
    const owner = randomUUID();
    const seeded: { sessionId: string; startedAt: Date }[] = [];
    for (let i = 0; i < 22; i++) {
      seeded.push(await seedSession({ userId: owner, startedAt: daysAgo(i + 1) }));
    }

    const latest20 = await history.load(owner, { since: SINCE, take: 25 });
    expect(latest20).toHaveLength(20);
    expect(latest20[0]?.sessionId).toBe(seeded[0]?.sessionId);
    expect(latest20[19]?.sessionId).toBe(seeded[19]?.sessionId);

    const beforeSecond = await history.load(owner, {
      since: SINCE,
      take: 20,
      before: seeded[1]?.startedAt,
    });
    expect(beforeSecond).toHaveLength(20);
    expect(beforeSecond[0]?.sessionId).toBe(seeded[2]?.sessionId);
  });
});
