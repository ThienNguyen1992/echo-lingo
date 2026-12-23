import { describe, expect, it } from 'vitest';

import { Correction, MAX_MEMORIES, MEMORY_TEXT_MAX, MemoryItem, MemoryList } from '../src/index.js';

// T014 (feature 016): the shapes of the "What the partner remembers" page and the earlier mistake.

const ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const MEMORY = {
  id: ID,
  kind: 'work_study',
  text: 'Studies nursing',
  source: 'I am studying nursing in Da Nang.',
  sessionId: ID,
  lastSeenAt: '2026-12-23T09:00:00.000Z',
};
const CARD = {
  id: ID,
  messageId: ID,
  kind: 'grammar',
  category: 'tense',
  said: 'Yesterday I meet my friend.',
  wrong: 'meet',
  corrected: 'Yesterday I met my friend.',
  natural: 'I met up with a friend yesterday.',
  explanationVi: 'Dùng quá khứ đơn khi nói về việc đã xảy ra.',
  dismissed: false,
};

describe('MemoryItem and MemoryList', () => {
  it('reads a memory and an empty list', () => {
    expect(MemoryItem.parse(MEMORY)).toEqual(MEMORY);
    expect(MemoryList.parse({ memories: [] })).toEqual({ memories: [] });
  });

  it.each([
    ['an unknown kind', { kind: 'health' }],
    ['an empty text', { text: '' }],
    ['a text over the limit', { text: 'a'.repeat(MEMORY_TEXT_MAX + 1) }],
  ])('refuses %s', (_name, change) => {
    expect(MemoryItem.safeParse({ ...MEMORY, ...change }).success).toBe(false);
  });

  it('refuses more memories than one learner may have', () => {
    const memories = Array.from({ length: MAX_MEMORIES + 1 }, () => MEMORY);
    expect(MemoryList.safeParse({ memories }).success).toBe(false);
  });
});

describe('Correction.earlier', () => {
  it('is optional: a card without it is still valid', () => {
    expect(Correction.parse(CARD)).toEqual(CARD);
  });

  it('keeps the earlier sentence, its correction and its date', () => {
    const earlier = {
      said: 'Last week I meet my friend.',
      corrected: 'Last week I met my friend.',
      at: '2026-12-10T08:00:00.000Z',
    };
    expect(Correction.parse({ ...CARD, earlier }).earlier).toEqual(earlier);
    expect(Correction.safeParse({ ...CARD, earlier: { ...earlier, said: '' } }).success).toBe(
      false,
    );
  });
});
