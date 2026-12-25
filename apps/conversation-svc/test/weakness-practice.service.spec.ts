import { PracticePreview, WeaknessProfile } from '@echo-lingo/contracts';
import type { MistakeCategory } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import { Clock } from '../src/mc/clock';
import { FakeReviewWordsClient } from '../src/weaknesses/fake-review-words.client';
import { FakeWeaknessHistoryRepository } from '../src/weaknesses/fake-weakness-history.repository';
import type { FakeHistoryEntry } from '../src/weaknesses/fake-weakness-history.repository';
import { WeaknessPracticeService } from '../src/weaknesses/weakness-practice.service';

// T007, T020 (feature 014): the list and the preview read the owner's history and use no model.

const NOW = new Date('2026-12-21T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

class FixedClock extends Clock {
  now(): Date {
    return NOW;
  }
}

/** A dependency that must not be used: reading anything from it fails the test. */
function untouched<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get: () => {
      throw new Error(`${name} must not be used here`);
    },
  });
}

/** Everything `start` needs is out of reach, so the list and the preview prove they do without (FR-010). */
function readOnlyService(repo: FakeWeaknessHistoryRepository, words = new FakeReviewWordsClient()) {
  return new WeaknessPracticeService(
    repo,
    new FixedClock(),
    words,
    untouched('learner profile'),
    untouched('daily limit'),
    untouched('topic generator'),
    untouched('topics'),
    untouched('sessions'),
    untouched('session starter'),
  );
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
  const service = readOnlyService(repo);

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

describe('WeaknessPracticeService.preview', () => {
  const repo = new FakeWeaknessHistoryRepository();
  const words = new FakeReviewWordsClient();
  const service = readOnlyService(repo, words);

  const threeOf = (categories: MistakeCategory[]) =>
    [1, 2, 3].map((day) => session('u1', `s${day}`, day, categories));

  beforeEach(() => {
    words.available = [];
    words.reads = [];
  });

  it('shows the top 2 weak points with their hints and the review words, creating nothing', async () => {
    // Four sessions of tense, three of article and pronoun: the third one is left out.
    repo.replace([...threeOf(['tense', 'article', 'pronoun']), session('u1', 's4', 4, ['tense'])]);
    words.available = ['reserve', 'available'];
    const preview = PracticePreview.parse(await service.preview('u1'));
    expect(preview).toMatchObject({ canStart: true, reviewWords: ['reserve', 'available'] });
    expect(preview.focus.map(({ key }) => key)).toEqual(['tense', 'article']);
    expect(preview.focus[0]?.hintVi).toBe('Kể về chuyện đã xảy ra hoặc kế hoạch sắp tới');
    expect(words.reads).toEqual(['u1']);
  });

  it('leaves the words and the pronunciation part empty when there are none', async () => {
    repo.replace(threeOf(['tense']));
    expect(await service.preview('u1')).toMatchObject({ reviewWords: [], pronunciation: [] });
  });

  it('cannot start without a weak point and does not ask for words', async () => {
    repo.replace([session('u1', 's1', 1, ['tense'])]);
    const preview = PracticePreview.parse(await service.preview('u1'));
    expect(preview).toEqual({ canStart: false, focus: [], reviewWords: [], pronunciation: [] });
    expect(words.reads).toEqual([]);
  });

  it('never offers an improved weak point (FR-008)', async () => {
    // Tense only in the 3 oldest of 8 sessions; article in the newest 3.
    repo.replace(
      [1, 2, 3, 4, 5, 6, 7, 8].map((day) =>
        session('u1', `s${day}`, day, day > 5 ? ['tense'] : day <= 3 ? ['article'] : []),
      ),
    );
    expect((await service.list('u1')).improved.map(({ key }) => key)).toEqual(['cat:tense']);
    const preview = await service.preview('u1');
    expect(preview.focus.map(({ key }) => key)).toEqual(['article']);
  });

  it('gives one own sentence of 3-200 characters per weak word, under one focus', async () => {
    const said = 'I think this is right.';
    const mistake = (wrong: string, sentence: string) => ({
      wrong,
      said: sentence,
      corrected: sentence,
      dismissedAt: null,
    });
    repo.replace(
      [1, 2, 3].map((day) => ({
        ...session('u1', `s${day}`, day, []),
        pronunciationMistakes: [mistake('think', said), mistake('world', 'w'.repeat(201))],
      })),
    );
    const preview = PracticePreview.parse(await service.preview('u1'));
    expect(preview.focus.map(({ key }) => key)).toEqual(['pronunciation']);
    // The sentence of "world" is too long for the sentence practice, so the word is left out.
    expect(preview.pronunciation).toEqual([{ text: said, word: 'think' }]);
  });

  it('logs one line with counts and keys only (FR-028)', async () => {
    const spy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      repo.replace(threeOf(['tense']));
      words.available = ['reserve'];
      await service.preview('u1');
      expect(spy.mock.calls).toEqual([['practice preview focus=tense words=1 pronunciation=0']]);
    } finally {
      spy.mockRestore();
    }
  });
});
