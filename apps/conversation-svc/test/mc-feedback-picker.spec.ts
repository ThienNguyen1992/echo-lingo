import type { MistakeCategory } from '@echo-lingo/contracts';

import { FeedbackPicker, rankMistakes } from '../src/mc/feedback-picker';
import type { MistakeRepository } from '../src/persistence/mistake.repository';
import type { MistakeRecord } from '../src/persistence/records';

// T012 (feature 009, US2): the feedback names at most three real, stored mistakes.

let counter = 0;
function mistake(over: Partial<MistakeRecord> = {}): MistakeRecord {
  counter += 1;
  return {
    id: `m${String(counter).padStart(3, '0')}`,
    sessionId: 's',
    messageId: `msg${counter}`,
    position: 0,
    kind: 'grammar',
    category: 'tense',
    changesMeaning: false,
    wrong: `wrong ${counter}`,
    corrected: `corrected ${counter}`,
    natural: 'n',
    explanationVi: 'e',
    mode: 'balanced',
    cardShown: true,
    dismissedAt: null,
    createdAt: new Date(Date.UTC(2026, 11, 20, 10, 0, counter)),
    ...over,
  } as MistakeRecord;
}

const picker = (rows: MistakeRecord[]) =>
  new FeedbackPicker({
    listBySession: () => Promise.resolve(rows),
  } as unknown as MistakeRepository);
const session = { id: 's', userId: 'u' };

describe('rankMistakes', () => {
  it('puts a mistake that changes the meaning first, then the commonest kind, then the newest', () => {
    const meaning = mistake({ changesMeaning: true, category: 'article' });
    const tenseOld = mistake({ category: 'tense' });
    const tenseNew = mistake({ category: 'tense' });
    const single = mistake({ category: 'preposition' });
    const ranked = rankMistakes([single, tenseOld, meaning, tenseNew]);
    expect(ranked.map((m) => m.id)).toEqual([meaning.id, tenseNew.id, tenseOld.id, single.id]);
  });

  it('leaves out the mistakes the learner dismissed', () => {
    const kept = mistake();
    const dismissed = mistake({ dismissedAt: new Date() });
    expect(rankMistakes([dismissed, kept]).map((m) => m.id)).toEqual([kept.id]);
  });
});

describe('FeedbackPicker', () => {
  it('has nothing to name for a session with no mistakes', async () => {
    expect(await picker([]).pick(session)).toEqual({ mistakes: [], practice: null });
  });

  it('returns one mistake with its corrected sentence as the practice', async () => {
    const only = mistake({ wrong: 'I goed', corrected: 'I went home yesterday.' });
    expect(await picker([only]).pick(session)).toEqual({
      mistakes: [{ wrong: 'I goed', corrected: 'I went home yesterday.' }],
      practice: 'I went home yesterday.',
    });
  });

  it('returns at most three of ten, and only stored ones', async () => {
    const rows = Array.from({ length: 10 }, () =>
      mistake({ category: 'other' as MistakeCategory }),
    );
    const { mistakes } = await picker(rows).pick(session);
    expect(mistakes).toHaveLength(3);
    const stored = new Set(rows.map((m) => m.wrong));
    for (const item of mistakes) expect(stored.has(item.wrong)).toBe(true);
  });

  it('keeps a practice sentence of the plan within 500 characters', async () => {
    const long = mistake({ changesMeaning: true, corrected: 'x'.repeat(501) });
    const short = mistake({ corrected: 'A short one.' });
    const { practice, mistakes } = await picker([long, short]).pick(session);
    expect(practice).toBe('A short one.');
    expect(mistakes).toHaveLength(2);
  });
});
