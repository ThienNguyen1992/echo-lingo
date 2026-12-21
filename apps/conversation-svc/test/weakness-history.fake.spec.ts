import { FakeWeaknessHistoryRepository } from '../src/weaknesses/fake-weakness-history.repository';

// T006 (feature 014): kiểm tra FakeWeaknessHistoryRepository giữ đúng quy tắc lọc như Postgres.

const NOW = new Date('2026-12-21T12:00:00.000Z');
const SINCE = new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

describe('FakeWeaknessHistoryRepository', () => {
  it('filters by owner, ended status, ready report, time bounds, and non-dismissed pronunciation words', async () => {
    const repo = new FakeWeaknessHistoryRepository([
      {
        userId: 'u1',
        sessionId: 's-new',
        status: 'ended',
        reportStatus: 'ready',
        startedAt: daysAgo(1),
        corrections: [
          {
            original: 'I go yesterday',
            corrected: 'I went yesterday',
            explanationVi: 'Quá khứ đơn.',
            type: 'grammar',
            category: 'tense',
          },
        ],
        pronunciationMistakes: [
          { wrong: ' Think ', said: 'I think so', corrected: 'I think so', dismissedAt: null },
          { wrong: 'skip', said: 'skip it', corrected: 'skip it', dismissedAt: NOW },
        ],
      },
      {
        userId: 'u1',
        sessionId: 's-older',
        status: 'ended',
        reportStatus: 'ready',
        startedAt: daysAgo(5),
        corrections: [],
      },
      {
        userId: 'u1',
        sessionId: 's-short',
        status: 'ended',
        reportStatus: 'short',
        startedAt: daysAgo(2),
        corrections: [],
      },
      {
        userId: 'u1',
        sessionId: 's-too-old',
        status: 'ended',
        reportStatus: 'ready',
        startedAt: daysAgo(31),
        corrections: [],
      },
      {
        userId: 'u2',
        sessionId: 's-other',
        status: 'ended',
        reportStatus: 'ready',
        startedAt: daysAgo(1),
        corrections: [],
      },
    ]);

    const all = await repo.load('u1', { since: SINCE, take: 20 });
    expect(all.map((s) => s.sessionId)).toEqual(['s-new', 's-older']);
    expect(all[0]?.words).toEqual([{ word: 'think', said: 'I think so', corrected: 'I think so' }]);

    const beforeNew = await repo.load('u1', { since: SINCE, take: 20, before: daysAgo(1) });
    expect(beforeNew.map((s) => s.sessionId)).toEqual(['s-older']);

    repo.replace([]);
    expect(await repo.load('u1', { since: SINCE, take: 20 })).toEqual([]);
  });
});
