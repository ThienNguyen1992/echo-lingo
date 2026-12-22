import { WeaknessProfile } from '@echo-lingo/contracts';
import type { MistakeCategory } from '@echo-lingo/contracts';

import { Clock } from '../src/mc/clock';
import { FakeWeaknessHistoryRepository } from '../src/weaknesses/fake-weakness-history.repository';
import type { FakeHistoryEntry } from '../src/weaknesses/fake-weakness-history.repository';
import { WeaknessPracticeService } from '../src/weaknesses/weakness-practice.service';

// T007 (feature 014): the list service loads the owner's history and uses no model.

const NOW = new Date('2026-12-21T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

class FixedClock extends Clock {
  now(): Date {
    return NOW;
  }
}

function session(
  userId: string,
  id: string,
  daysBack: number,
  categories: MistakeCategory[],
): FakeHistoryEntry {
  return {
    userId,
    sessionId: id,
    status: 'ended',
    reportStatus: 'ready',
    startedAt: daysAgo(daysBack),
    corrections: categories.map((category) => ({
      original: `said ${id}`,
      corrected: `fixed ${id}`,
      explanationVi: 'Giải thích.',
      type: 'grammar',
      category,
    })),
  };
}

describe('WeaknessPracticeService.list', () => {
  const repo = new FakeWeaknessHistoryRepository();
  // The constructor takes only the history and the clock: no model class can be injected (FR-010).
  const service = new WeaknessPracticeService(repo, new FixedClock());

  it('lists the weakness that appears in 4 of 5 sessions and not the one-off (SC-001)', async () => {
    repo.replace([
      session('u1', 's1', 1, ['tense']),
      session('u1', 's2', 2, ['tense', 'article']),
      session('u1', 's3', 3, ['tense']),
      session('u1', 's4', 4, []),
      session('u1', 's5', 5, ['tense']),
    ]);
    const profile = WeaknessProfile.parse(await service.list('u1'));
    expect(profile.status).toBe('ok');
    expect(profile.weaknesses.map((w) => [w.key, w.sessionCount, w.historySize])).toEqual([
      ['cat:tense', 4, 5],
    ]);
  });

  it('answers not_enough with the number of sessions still needed', async () => {
    repo.replace([session('u1', 's1', 1, ['tense']), session('u1', 's2', 2, ['tense'])]);
    const profile = WeaknessProfile.parse(await service.list('u1'));
    expect(profile).toMatchObject({ status: 'not_enough', needed: 1, historySize: 2 });
  });

  it('never mixes learners: another learner has an empty history', async () => {
    repo.replace([
      session('u1', 's1', 1, ['tense']),
      session('u1', 's2', 2, ['tense']),
      session('u1', 's3', 3, ['tense']),
    ]);
    expect((await service.list('u1')).weaknesses).toHaveLength(1);
    expect(await service.list('u2')).toMatchObject({ status: 'not_enough', needed: 3 });
  });

  it('ignores sessions older than 30 days', async () => {
    repo.replace([
      session('u1', 's1', 1, ['tense']),
      session('u1', 's2', 2, ['tense']),
      session('u1', 's3', 31, ['tense']),
    ]);
    expect(await service.list('u1')).toMatchObject({ status: 'not_enough', historySize: 2 });
  });
});
