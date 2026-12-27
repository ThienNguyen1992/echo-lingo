import { describe, expect, it } from 'vitest';

import {
  CustomAssessmentResult,
  PronunciationProgress,
  eventSchema,
  parseEvent,
} from '../src/index.js';

// T068 (feature 008): the progress answer and the event that feeds it.

const GROUP = {
  category: 'th-sounds',
  overall: 71,
  accuracy: 68,
  fluency: 80,
  prosody: 70,
  scoredAt: '2026-12-13T08:12:44.000Z',
};
const PROGRESS = { today: { day: '2026-12-13', attempts: 3, average: 74.3 }, groups: [GROUP] };

describe('PronunciationProgress', () => {
  it('accepts the answer of a learner who has tried a group', () => {
    expect(PronunciationProgress.parse(PROGRESS)).toEqual(PROGRESS);
  });

  it('accepts a learner without attempts: average null and no groups', () => {
    const empty = { today: { day: '2026-12-13', attempts: 0, average: null }, groups: [] };
    expect(PronunciationProgress.parse(empty)).toEqual(empty);
  });

  it.each([
    ['a score above 100', { ...PROGRESS, groups: [{ ...GROUP, overall: 101 }] }],
    ['a negative attempt count', { ...PROGRESS, today: { ...PROGRESS.today, attempts: -1 } }],
    ['a fractional attempt count', { ...PROGRESS, today: { ...PROGRESS.today, attempts: 1.5 } }],
    ['a day that is not YYYY-MM-DD', { ...PROGRESS, today: { ...PROGRESS.today, day: '13/12' } }],
    ['a scoredAt that is not a timestamp', { ...PROGRESS, groups: [{ ...GROUP, scoredAt: 'x' }] }],
    ['an unknown field', { ...PROGRESS, streak: 4 }],
    ['an empty category', { ...PROGRESS, groups: [{ ...GROUP, category: '' }] }],
  ])('rejects %s', (_name, body) => {
    expect(PronunciationProgress.safeParse(body).success).toBe(false);
  });
});

describe('pronunciation.assessed', () => {
  const event = {
    eventId: 'c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f',
    type: 'pronunciation.assessed',
    version: 1,
    occurredAt: '2026-12-13T15:06:00.000+07:00',
    payload: {
      userId: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10',
      category: 'th-sounds',
      overall: 72.5,
      accuracy: 68,
      fluency: 80,
      prosody: 70,
    },
  };

  it('is parsed and keeps its payload', () => {
    expect(parseEvent(event).payload).toEqual(event.payload);
    expect(eventSchema('pronunciation.assessed').safeParse(event).success).toBe(true);
  });

  it('is refused with a score above 100', () => {
    const bad = { ...event, payload: { ...event.payload, prosody: 120 } };
    expect(() => parseEvent(bad)).toThrow();
  });
});

// T053 (feature 012): the answer of Say it again.
describe('CustomAssessmentResult', () => {
  const word = (index: number, rating: 'good' | 'wrong') => ({
    index,
    text: `w${index}`,
    rating,
    score: rating === 'good' ? 95 : 20,
    expected: 'x',
    heard: 'x',
    phones: [],
  });
  const OK = {
    sentenceId: 'custom',
    quality: 'ok',
    reasons: [],
    overall: 90,
    accuracy: 91,
    fluency: 88,
    prosody: 85,
    words: [word(0, 'good'), word(1, 'wrong')],
    hints: [],
    pitch: { learner: [], reference: null },
    durationSec: 1.5,
    timingsMs: { decode: 1, assess: 2, reference: 0 },
    matchesSentence: true,
  };

  it('accepts a scored answer and keeps the fields the service adds', () => {
    const withDetails = {
      ...OK,
      words: [
        {
          ...word(0, 'wrong'),
          expected: 'θɪŋk',
          heard: 'tɪŋk',
          phones: [{ expected: 'θ', heard: 't', status: 'wrong' }],
        },
        word(1, 'good'),
      ],
      hints: [
        {
          group: 'th-sounds',
          severity: 1,
          wordIndexes: [0],
          messageVi: 'Từ *think*: /θ/ nghe như /t/.',
          titleVi: 'Âm th',
        },
      ],
    };
    const misheard = [
      { wordIndex: 0, said: 'think', saidVi: 'nghĩ', heardAs: 'sink', heardAsVi: 'bồn rửa' },
    ];
    const parsed = CustomAssessmentResult.parse({ ...withDetails, misheard });
    expect(parsed.misheard).toEqual(misheard);
    expect(parsed.matchesSentence).toBe(true);
    expect(parsed.words).toHaveLength(2);
    expect(parsed.words[0]?.phones).toEqual([{ expected: 'θ', heard: 't', status: 'wrong' }]);
    expect(parsed.hints[0]?.group).toBe('th-sounds');
    expect((parsed as Record<string, unknown>).durationSec).toBe(1.5);
  });

  it('accepts a scored answer for a different sentence (shown without a score by the page)', () => {
    expect(CustomAssessmentResult.parse({ ...OK, matchesSentence: false }).matchesSentence).toBe(
      false,
    );
  });

  it('accepts silence: unusable, no score, not a match', () => {
    const silence = {
      ...OK,
      quality: 'unusable',
      reasons: ['silent'],
      overall: null,
      accuracy: null,
      fluency: null,
      prosody: null,
      words: [],
      matchesSentence: false,
    };
    expect(CustomAssessmentResult.parse(silence).quality).toBe('unusable');
  });

  it('refuses an unusable recording that is a match or has a score', () => {
    const unusable = { ...OK, quality: 'unusable' };
    expect(CustomAssessmentResult.safeParse(unusable).success).toBe(false);
    expect(
      CustomAssessmentResult.safeParse({
        ...unusable,
        overall: null,
        accuracy: null,
        fluency: null,
        prosody: null,
      }).success,
    ).toBe(false);
  });

  it('refuses an answer without matchesSentence, with a score over 100 or with an unknown rating', () => {
    const without: Record<string, unknown> = { ...OK };
    delete without.matchesSentence;
    expect(CustomAssessmentResult.safeParse(without).success).toBe(false);
    expect(CustomAssessmentResult.safeParse({ ...OK, overall: 101 }).success).toBe(false);
    expect(
      CustomAssessmentResult.safeParse({ ...OK, words: [{ ...word(0, 'good'), rating: 'fine' }] })
        .success,
    ).toBe(false);
  });
});
