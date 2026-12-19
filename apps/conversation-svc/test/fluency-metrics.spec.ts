import { calculateFluencyMetrics, countFillers, countWords } from '../src/reports/fluency-metrics';

describe('fluency-metrics (FB-03)', () => {
  it('returns zero turn length and omits speed on empty input', () => {
    expect(calculateFluencyMetrics([])).toEqual({
      wordsPerMinute: null,
      fillerCount: 0,
      avgTurnWords: 0,
    });
  });

  it('omits wordsPerMinute on typing-only sessions without dividing by zero', () => {
    expect(
      calculateFluencyMetrics([
        { content: 'Hello! I went to school yesterday.', audioDurationMs: null, words: null },
        { content: 'It was um very fun, like really cool.', audioDurationMs: 0 },
      ]),
    ).toEqual({
      wordsPerMinute: null,
      fillerCount: 2,
      avgTurnWords: 7,
    });
  });

  it('computes WPM from STT word timestamps on a single spoken turn', () => {
    const result = calculateFluencyMetrics([
      {
        content: 'I really enjoy walking by the river every morning.',
        audioDurationMs: 8000,
        words: [
          { word: 'I', start: 0.5, end: 0.6 },
          { word: 'really', start: 0.7, end: 1.0 },
          { word: 'enjoy', start: 1.1, end: 1.5 },
          { word: 'walking', start: 1.6, end: 2.0 },
          { word: 'by', start: 2.1, end: 2.3 },
          { word: 'the', start: 2.4, end: 2.6 },
          { word: 'river', start: 2.7, end: 3.1 },
          { word: 'every', start: 3.2, end: 3.6 },
          { word: 'morning', start: 3.7, end: 4.5 },
        ],
      },
    ]);

    // 9 timed words in 4.0 seconds (0.5 -> 4.5) = 135 WPM.
    expect(result).toEqual({
      wordsPerMinute: 135,
      fillerCount: 0,
      avgTurnWords: 9,
    });
  });

  it('falls back to audioDurationMs when word timestamps are missing and handles mixed sessions', () => {
    const result = calculateFluencyMetrics([
      { content: 'Good morning! Nice to meet you.', audioDurationMs: 3_000 },
      { content: 'Sorry, my mic had an issue so I typed this message.' },
    ]);

    // Spoken turn alone: 6 words / 3 s = 120 WPM; avgTurnWords across both turns: (6 + 11) / 2 = 8.5.
    expect(result).toEqual({
      wordsPerMinute: 120,
      fillerCount: 0,
      avgTurnWords: 8.5,
    });
  });

  it('counts uppercase and punctuated fillers accurately without substring false positives', () => {
    const text =
      'UM... well, You   Know, UH! I LIKE coffee, ER—basically I meant umbrella likeness, er?';
    // Match order hits: UM, You Know, UH, LIKE, ER, basically, er => 7 (not "umbrella", not "likeness").
    expect(countFillers(text)).toBe(7);

    expect(
      calculateFluencyMetrics([{ content: 'Um, well... actually!', audioDurationMs: null }]),
    ).toEqual({
      wordsPerMinute: null,
      fillerCount: 2,
      avgTurnWords: 3,
    });
  });

  it('supports configurable filler lists and ignores punctuation-only turns cleanly', () => {
    expect(countWords('... — ?!')).toBe(0);
    expect(countFillers('So, anyway, you know I tried.')).toBe(1);
    expect(countFillers('So, anyway, you know I tried.', ['anyway'])).toBe(1);

    const custom = calculateFluencyMetrics(
      [{ content: 'Well, basically I went home.' }, { content: 'Well... yes!' }],
      { fillers: ['well'] },
    );
    expect(custom).toEqual({
      wordsPerMinute: null,
      fillerCount: 2,
      avgTurnWords: 3.5,
    });
  });
});
