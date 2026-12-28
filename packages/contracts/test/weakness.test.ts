import { describe, expect, it } from 'vitest';

import {
  MISTAKE_CATEGORIES,
  PracticePreview,
  StartWeaknessPracticeRequest,
  WEAKNESS_HINTS_VI,
  WEAKNESS_KEYS,
  WEAKNESS_LIMITS,
  WEAKNESS_NAMES_VI,
  Weakness,
  WeaknessKey,
  WeaknessListKey,
  WeaknessPracticeReport,
  WeaknessProfile,
} from '../src/index.js';

// T001 (feature 014): hợp đồng danh sách điểm yếu, màn hình xem trước và khối báo cáo luyện điểm yếu.

const VALID_WEAKNESS = {
  key: 'cat:tense',
  kind: 'grammar',
  nameVi: WEAKNESS_NAMES_VI.tense,
  sessionCount: 4,
  historySize: 5,
  lastSeenAt: '2026-12-20T09:12:00.000Z',
  trend: 'better',
  examples: [
    {
      said: 'I go to the park yesterday.',
      corrected: 'I went to the park yesterday.',
      explanationVi: 'Dùng quá khứ đơn với trạng từ yesterday.',
    },
  ],
} as const;

describe('weakness keys and copy maps', () => {
  it('gives every MistakeCategory except "other" a Vietnamese name and topic hint', () => {
    const nonOther = MISTAKE_CATEGORIES.filter((c) => c !== 'other');
    for (const category of nonOther) {
      expect(WEAKNESS_NAMES_VI[category].trim().length).toBeGreaterThan(0);
      expect(WEAKNESS_HINTS_VI[category].trim().length).toBeGreaterThan(0);
    }
    expect(WEAKNESS_NAMES_VI.pronunciation.trim().length).toBeGreaterThan(0);
    expect(WEAKNESS_HINTS_VI.pronunciation.trim().length).toBeGreaterThan(0);
    expect(WEAKNESS_KEYS).toHaveLength(nonOther.length + 1);
  });

  it('never accepts "other" in focus keys or list keys', () => {
    expect(WeaknessKey.safeParse('other').success).toBe(false);
    expect(WeaknessKey.safeParse('cat:tense').success).toBe(false);
    expect(WeaknessKey.safeParse('tense').success).toBe(true);
    expect(WeaknessKey.safeParse('pronunciation').success).toBe(true);

    expect(WeaknessListKey.safeParse('cat:other').success).toBe(false);
    expect(WeaknessListKey.safeParse('other').success).toBe(false);
    expect(WeaknessListKey.safeParse('cat:tense').success).toBe(true);
    expect(WeaknessListKey.safeParse('pron:think').success).toBe(true);
    expect(WeaknessListKey.safeParse('pron:').success).toBe(false);
    expect(WeaknessListKey.safeParse(`pron:${'a'.repeat(41)}`).success).toBe(false);
  });

  it('keeps the documented product limits 5/3/2/5/5', () => {
    expect(WEAKNESS_LIMITS.maxWeaknesses).toBe(5);
    expect(WEAKNESS_LIMITS.maxImproved).toBe(3);
    expect(WEAKNESS_LIMITS.maxExamples).toBe(2);
    expect(WEAKNESS_LIMITS.maxReviewWords).toBe(5);
    expect(WEAKNESS_LIMITS.maxPronunciation).toBe(5);
  });
});

describe('WeaknessProfile and Weakness bounds', () => {
  it('accepts up to 5 weaknesses and 3 improved items when status is ok', () => {
    const profile = WeaknessProfile.parse({
      status: 'ok',
      historySize: 5,
      needed: 0,
      weaknesses: [VALID_WEAKNESS],
      improved: [{ key: 'cat:article', nameVi: WEAKNESS_NAMES_VI.article, sessionCount: 3 }],
    });
    expect(profile.weaknesses).toHaveLength(1);
    expect(profile.improved).toHaveLength(1);

    const six = Array.from({ length: 6 }, () => VALID_WEAKNESS);
    expect(
      WeaknessProfile.safeParse({
        status: 'ok',
        historySize: 6,
        needed: 0,
        weaknesses: six,
        improved: [],
      }).success,
    ).toBe(false);

    const fourImproved = Array.from({ length: 4 }, () => ({
      key: 'cat:article',
      nameVi: WEAKNESS_NAMES_VI.article,
      sessionCount: 3,
    }));
    expect(
      WeaknessProfile.safeParse({
        status: 'ok',
        historySize: 6,
        needed: 0,
        weaknesses: [],
        improved: fourImproved,
      }).success,
    ).toBe(false);
  });

  it('requires empty weaknesses and improved when status is not_enough', () => {
    expect(
      WeaknessProfile.safeParse({
        status: 'not_enough',
        historySize: 2,
        needed: 1,
        weaknesses: [],
        improved: [],
      }).success,
    ).toBe(true);
    expect(
      WeaknessProfile.safeParse({
        status: 'not_enough',
        historySize: 2,
        needed: 1,
        weaknesses: [VALID_WEAKNESS],
        improved: [],
      }).success,
    ).toBe(false);
  });

  it('bounds examples to 1..2 per weakness', () => {
    expect(Weakness.safeParse({ ...VALID_WEAKNESS, examples: [] }).success).toBe(false);
    expect(
      Weakness.safeParse({
        ...VALID_WEAKNESS,
        examples: [
          VALID_WEAKNESS.examples[0],
          VALID_WEAKNESS.examples[0],
          VALID_WEAKNESS.examples[0],
        ],
      }).success,
    ).toBe(false);
  });
});

describe('PracticePreview, StartWeaknessPracticeRequest and WeaknessPracticeReport', () => {
  it('makes StartWeaknessPracticeRequest strict and bounded to 5/10/15/20', () => {
    expect(StartWeaknessPracticeRequest.safeParse({}).success).toBe(true);
    expect(StartWeaknessPracticeRequest.safeParse({ lengthMin: 5 }).success).toBe(true);
    expect(StartWeaknessPracticeRequest.safeParse({ lengthMin: 7 }).success).toBe(false);
    expect(StartWeaknessPracticeRequest.safeParse({ focus: ['tense'] }).success).toBe(false);
  });

  it('enforces preview limits and canStart/focus alignment', () => {
    expect(
      PracticePreview.safeParse({
        canStart: true,
        focus: [{ key: 'tense', nameVi: WEAKNESS_NAMES_VI.tense, hintVi: WEAKNESS_HINTS_VI.tense }],
        reviewWords: ['reserve'],
        pronunciation: [{ text: 'I think this works.', word: 'think' }],
      }).success,
    ).toBe(true);
    expect(
      PracticePreview.safeParse({ canStart: false, focus: [], reviewWords: [], pronunciation: [] })
        .success,
    ).toBe(true);
    expect(
      PracticePreview.safeParse({ canStart: true, focus: [], reviewWords: [], pronunciation: [] })
        .success,
    ).toBe(false);
  });

  it('validates WeaknessPracticeReport bounds and zero counts', () => {
    expect(
      WeaknessPracticeReport.safeParse({
        items: [{ key: 'tense', nameVi: WEAKNESS_NAMES_VI.tense, count: 0 }],
        improved: ['tense'],
      }).success,
    ).toBe(true);
    expect(WeaknessPracticeReport.safeParse({ items: [], improved: [] }).success).toBe(false);
  });
});
