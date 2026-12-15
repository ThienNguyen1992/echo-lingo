import { describe, expect, it } from 'vitest';

import { PronunciationProgress, eventSchema, parseEvent } from '../src/index.js';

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
