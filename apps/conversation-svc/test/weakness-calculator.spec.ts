import type { MistakeCategory, MistakeKind } from '@echo-lingo/contracts';
import { WEAKNESS_NAMES_VI } from '@echo-lingo/contracts';

import { calculateWeaknesses } from '../src/weaknesses/weakness-calculator';
import type {
  HistoryCorrection,
  HistorySession,
  HistoryWord,
} from '../src/weaknesses/weakness-calculator';

// T004–T005 (feature 014): kiểm thử mọi luật của hàm thuần calculateWeaknesses (research R3).

const NOW = new Date('2026-12-21T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

function corr(
  category: MistakeCategory,
  overrides: Partial<HistoryCorrection> = {},
): HistoryCorrection {
  return {
    original: 'I go to school yesterday.',
    corrected: 'I went to school yesterday.',
    explanationVi: 'Dùng quá khứ đơn vì có yesterday.',
    type: 'grammar',
    category,
    ...overrides,
  };
}

function session(
  id: string,
  days: number,
  corrections: HistoryCorrection[] = [],
  words: HistoryWord[] = [],
): HistorySession {
  return { sessionId: id, startedAt: daysAgo(days), corrections, words };
}

describe('calculateWeaknesses — empty state & window (R3 rules 1, 8)', () => {
  it('returns status not_enough with needed = 3 - historySize when fewer than 3 sessions', () => {
    const empty = calculateWeaknesses({ sessions: [], now: NOW });
    expect(empty).toEqual({
      status: 'not_enough',
      historySize: 0,
      needed: 3,
      weaknesses: [],
      improved: [],
    });

    const two = calculateWeaknesses({
      sessions: [session('s1', 1, [corr('tense')]), session('s2', 2, [corr('tense')])],
      now: NOW,
    });
    expect(two).toEqual({
      status: 'not_enough',
      historySize: 2,
      needed: 1,
      weaknesses: [],
      improved: [],
    });
  });

  it('drops sessions older than 30 days and keeps at most the newest 20', () => {
    const tooOld = [session('old1', 31, [corr('article')]), session('old2', 40, [corr('article')])];
    const recent = Array.from({ length: 22 }, (_, i) =>
      session(`s${i}`, i + 1, i === 20 || i === 21 ? [corr('preposition')] : []),
    );
    const result = calculateWeaknesses({ sessions: [...tooOld, ...recent], now: NOW });
    expect(result.status).toBe('ok');
    expect(result.historySize).toBe(20);
    // Buổi thứ 20, 21 bị loại khỏi 20 buổi mới nhất và buổi > 30 ngày không được tính.
    expect(result.weaknesses).toEqual([]);
  });
});

describe('calculateWeaknesses — qualifying, order, limits & evidence (R3 rules 2, 3, 4, 6)', () => {
  it('matches SC-001: 5 sessions, tense in 4, article in 1 -> lists tense with 4/5 and exact stored text', () => {
    const verbatim = 'I go to the park yesterday morning, honestly.';
    const corrected = 'I went to the park yesterday morning, honestly.';
    const explanation = 'Chia động từ quá khứ cho chuyện đã qua.';
    const sessions = [
      session('s1', 1, [
        corr('tense', { original: verbatim, corrected, explanationVi: explanation }),
      ]),
      session('s2', 2, [corr('tense', { original: 'She eat lunch early.' })]),
      session('s3', 3, [corr('article')]),
      session('s4', 4, [corr('tense')]),
      session('s5', 5, [corr('tense')]),
    ];

    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.status).toBe('ok');
    expect(result.historySize).toBe(5);
    expect(result.weaknesses).toHaveLength(1);
    expect(result.weaknesses[0]).toMatchObject({
      key: 'cat:tense',
      kind: 'grammar',
      nameVi: WEAKNESS_NAMES_VI.tense,
      sessionCount: 4,
      historySize: 5,
      lastSeenAt: daysAgo(1).toISOString(),
    });
    expect(result.weaknesses[0]?.examples).toEqual([
      { said: verbatim, corrected, explanationVi: explanation },
      {
        said: 'She eat lunch early.',
        corrected: 'I went to school yesterday.',
        explanationVi: 'Dùng quá khứ đơn vì có yesterday.',
      },
    ]);
  });

  it('never includes "other" even if it appears in every session', () => {
    const sessions = [
      session('s1', 1, [corr('other')]),
      session('s2', 2, [corr('other')]),
      session('s3', 3, [corr('other')]),
      session('s4', 4, [corr('other')]),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses).toEqual([]);
  });

  it('qualifies by appearing in the 2 newest sessions, not 2 older non-consecutive ones', () => {
    const sessions = [
      session('s1', 1, [corr('preposition')]),
      session('s2', 2, [corr('preposition')]),
      session('s3', 3, [corr('article')]),
      session('s4', 4, []),
      session('s5', 5, [corr('article')]),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses.map((w) => w.key)).toEqual(['cat:preposition']);
  });

  it('orders by sessionCount desc, then lastSeenAt desc, then key asc, keeping top 5', () => {
    const sessions = [
      // Xuất hiện mới nhất: word_choice (3 buổi, gần nhất ngày 1), tense (3 buổi, gần nhất ngày 2)
      // Đồng hạng ngày 2 và 3 buổi: article vs preposition -> article đứng trước preposition.
      session('s1', 1, [corr('word_choice', { type: 'wording' }), corr('conjunction')]),
      session('s2', 2, [
        corr('tense'),
        corr('article'),
        corr('preposition'),
        corr('conjunction'),
        corr('modal_verb'),
      ]),
      session('s3', 3, [
        corr('tense'),
        corr('article'),
        corr('preposition'),
        corr('word_choice', { type: 'wording' }),
        corr('modal_verb'),
      ]),
      session('s4', 4, [
        corr('tense'),
        corr('article'),
        corr('preposition'),
        corr('word_choice', { type: 'wording' }),
        corr('conjunction'),
        corr('modal_verb'),
      ]),
      session('s5', 5, [corr('plural_noun'), corr('comparison')]),
      session('s6', 6, [corr('plural_noun'), corr('comparison')]),
      session('s7', 7, [corr('plural_noun'), corr('comparison')]),
    ];

    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses.map((w) => w.key)).toEqual([
      'cat:conjunction',
      'cat:word_choice',
      'cat:article',
      'cat:modal_verb',
      'cat:preposition',
    ]);
  });

  it('picks evidence from different sessions first and counts 5 errors in 1 session as 1 session', () => {
    const manyInOne = Array.from({ length: 5 }, (_, i) => corr('tense', { original: `err-${i}` }));
    const sessions = [
      session('s1', 1, manyInOne),
      session('s2', 2, [corr('tense', { original: 'older-session-err' })]),
      session('s3', 3, []),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses).toHaveLength(1);
    expect(result.weaknesses[0]?.sessionCount).toBe(2);
    expect(result.weaknesses[0]?.examples.map((e) => e.said)).toEqual([
      'err-0',
      'older-session-err',
    ]);
  });

  it('shows the same sentence once, however many sessions it was said in', () => {
    const same = corr('tense', { original: 'same' });
    const sessions = [
      session('s1', 1, [same]),
      session('s2', 2, [same]),
      session('s3', 3, [same, corr('tense', { original: 'another' })]),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses[0]?.examples.map((e) => e.said)).toEqual(['same', 'another']);
  });

  it('builds pronunciation weaknesses from normalized words (tested with seeded data)', () => {
    const sessions = [
      session('s1', 1, [], [{ word: ' Think ', said: 'I think so.', corrected: 'I think so.' }]),
      session('s2', 2, [], [{ word: 'think', said: 'Let me think.', corrected: 'Let me think.' }]),
      session(
        's3',
        3,
        [],
        [{ word: 'THINK', said: 'What do you think?', corrected: 'What do you think?' }],
      ),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses[0]).toMatchObject({
      key: 'pron:think',
      kind: 'pronunciation',
      nameVi: 'Phát âm từ "think"',
      sessionCount: 3,
      historySize: 3,
    });
  });

  it('resolves kind ties to grammar over wording', () => {
    const make = (id: string, d: number, type: MistakeKind) =>
      session(id, d, [corr('word_order', { type })]);
    const sessions = [
      make('s1', 1, 'wording'),
      make('s2', 2, 'grammar'),
      make('s3', 3, 'wording'),
      make('s4', 4, 'grammar'),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses[0]?.kind).toBe('grammar');
  });
});

describe('calculateWeaknesses — trend & improved (R3 rules 5, 7)', () => {
  it('always sets trend = "same" when historySize < 4', () => {
    const sessions = [
      session('s1', 1, []),
      session('s2', 2, [corr('tense'), corr('tense')]),
      session('s3', 3, [corr('tense'), corr('tense')]),
    ];
    // Qualifying bằng 2 buổi s2/s3? Không: cần s0 & s1 hoặc >=3; dùng 3 buổi:
    const three = [
      session('s1', 1, [corr('tense')]),
      session('s2', 2, [corr('tense')]),
      session('s3', 3, [corr('tense'), corr('tense'), corr('tense'), corr('tense'), corr('tense')]),
    ];
    expect(calculateWeaknesses({ sessions: three, now: NOW }).weaknesses[0]?.trend).toBe('same');
    expect(calculateWeaknesses({ sessions, now: NOW }).weaknesses).toEqual([]);
  });

  it('detects better / worse / same comparing mean of newest 3 vs older sessions (>= 1 diff)', () => {
    // s1..s3: 0, 1, 1 lỗi tense (recent = 2/3); s4..s5: 2, 2 lỗi tense (older = 2) -> older - recent = 4/3 >= 1 -> better
    // s1..s3: 3, 2, 0 lỗi article (recent = 5/3); s4..s5: 1, 0 lỗi article (older = 1/2) -> recent - older = 7/6 >= 1 -> worse
    // s1..s3: 1, 1, 1 lỗi preposition (recent = 1); s4..s5: 2, 1 lỗi preposition (older = 1.5) -> diff = 0.5 -> same
    const sessions = [
      session('s1', 1, [corr('article'), corr('article'), corr('article'), corr('preposition')]),
      session('s2', 2, [corr('tense'), corr('article'), corr('article'), corr('preposition')]),
      session('s3', 3, [corr('tense'), corr('preposition')]),
      session('s4', 4, [
        corr('tense'),
        corr('tense'),
        corr('article'),
        corr('preposition'),
        corr('preposition'),
      ]),
      session('s5', 5, [corr('tense'), corr('tense'), corr('preposition')]),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    const trendOf = (key: string) => result.weaknesses.find((w) => w.key === key)?.trend;
    expect(trendOf('cat:tense')).toBe('better');
    expect(trendOf('cat:article')).toBe('worse');
    expect(trendOf('cat:preposition')).toBe('same');
  });

  it('handles exact 8/3 vs 5/3 trend difference cleanly without float rounding error', () => {
    // 6 buổi: s1..s3 có 5 lỗi (mean 5/3), s4..s6 có 8 lỗi (mean 8/3) -> chênh đúng 1.0 -> better
    const sessions = [
      session('s1', 1, [corr('tense'), corr('tense')]),
      session('s2', 2, [corr('tense'), corr('tense')]),
      session('s3', 3, [corr('tense')]),
      session('s4', 4, [corr('tense'), corr('tense'), corr('tense')]),
      session('s5', 5, [corr('tense'), corr('tense'), corr('tense')]),
      session('s6', 6, [corr('tense'), corr('tense')]),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses[0]?.trend).toBe('better');
  });

  it('computes improved over older sessions after newest 5 and returns at most 3 (US3)', () => {
    // Với < 6 buổi: improved luôn rỗng.
    const five = Array.from({ length: 5 }, (_, i) => session(`s${i}`, i + 1, []));
    expect(calculateWeaknesses({ sessions: five, now: NOW }).improved).toEqual([]);

    // 9 buổi: 5 buổi mới nhất (s0..s4) sạch bóng article/modal_verb/pronoun/conjunction.
    // Trong s5..s8 (4 buổi cũ hơn): article (3 buổi), modal_verb (3 buổi), pronoun (3 buổi), conjunction (2 buổi mới của phần cũ: s5 & s6).
    const sessions = [
      session('s0', 1, []),
      session('s1', 2, []),
      session('s2', 3, []),
      session('s3', 4, []),
      session('s4', 5, []),
      session('s5', 6, [corr('article'), corr('modal_verb'), corr('pronoun'), corr('conjunction')]),
      session('s6', 7, [corr('article'), corr('modal_verb'), corr('conjunction')]),
      session('s7', 8, [corr('article'), corr('pronoun')]),
      session('s8', 9, [corr('modal_verb'), corr('pronoun')]),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses).toEqual([]);
    expect(result.improved).toHaveLength(3);
    expect(result.improved.map((item) => item.key)).toEqual([
      'cat:article',
      'cat:modal_verb',
      'cat:pronoun',
    ]);

    // Nếu chỉ có conjunction xuất hiện ở 2 buổi liền kề ngay sau 5 buổi mới nhất (s5, s6) -> cũng vào improved.
    const twoOlderConsecutive = [
      session('n0', 1, []),
      session('n1', 2, []),
      session('n2', 3, []),
      session('n3', 4, []),
      session('n4', 5, []),
      session('n5', 6, [corr('conjunction')]),
      session('n6', 7, [corr('conjunction')]),
      session('n7', 8, []),
    ];
    expect(calculateWeaknesses({ sessions: twoOlderConsecutive, now: NOW }).improved).toEqual([
      { key: 'cat:conjunction', nameVi: WEAKNESS_NAMES_VI.conjunction, sessionCount: 2 },
    ]);
  });

  it('turns an improved weakness back into an active weakness when it recurs in 3 sessions (US3 scenario 3)', () => {
    // Thêm lỗi tense vào s0, s1, s2 sau khi đã có ở s5..s7 -> phải quay lại danh sách weaknesses, biến mất khỏi improved.
    const sessions = [
      session('s0', 1, [corr('tense')]),
      session('s1', 2, [corr('tense')]),
      session('s2', 3, [corr('tense')]),
      session('s3', 4, []),
      session('s4', 5, []),
      session('s5', 6, [corr('tense')]),
      session('s6', 7, [corr('tense')]),
      session('s7', 8, [corr('tense')]),
    ];
    const result = calculateWeaknesses({ sessions, now: NOW });
    expect(result.weaknesses.map((w) => w.key)).toEqual(['cat:tense']);
    expect(result.improved).toEqual([]);
  });
});
