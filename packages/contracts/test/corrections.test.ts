import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CORRECTION_MODES,
  Correction,
  CorrectionMode,
  CorrectionsEvent,
  DEFAULT_CORRECTION_MODE,
  MAX_CARDS_ACCURACY_FIRST,
  MISTAKE_CATEGORIES,
  MISTAKE_KINDS,
  MISTAKE_LIMITS,
  Mistake,
  MistakeCategory,
  Message,
  MistakeList,
  SERVER_EVENTS,
  ServerPayloads,
  TURN_STREAM_EVENTS,
  TEXT_MISTAKE_KINDS,
  TurnStreamEvent,
} from '../src/index.js';

// T002 (feature 012): shapes shared by conversation-svc, user-svc, the gateway and the web.

const ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const MESSAGE_ID = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
const CARD = {
  id: ID,
  messageId: MESSAGE_ID,
  kind: 'grammar',
  category: 'tense',
  said: 'Yesterday I go to the supermarket.',
  wrong: 'I go',
  corrected: 'Yesterday I went to the supermarket.',
  natural: 'I went grocery shopping yesterday.',
  explanationVi: 'Dùng quá khứ đơn khi nói về việc đã xảy ra.',
  dismissed: false,
};
const MISTAKE = {
  ...CARD,
  changesMeaning: true,
  cardShown: true,
  mode: 'balanced',
  createdAt: '2026-12-15T10:00:00.000Z',
};

describe('CorrectionMode', () => {
  it('has the three modes and Balanced is the default', () => {
    expect(CORRECTION_MODES).toEqual(['fluency_first', 'balanced', 'accuracy_first']);
    expect(DEFAULT_CORRECTION_MODE).toBe('balanced');
  });

  it('refuses an unknown mode', () => {
    expect(CorrectionMode.safeParse('strict').success).toBe(false);
    expect(CorrectionMode.safeParse('').success).toBe(false);
  });
});

describe('mistake kinds and categories', () => {
  it('lists 14 categories, `other` last', () => {
    expect(MISTAKE_CATEGORIES).toHaveLength(14);
    expect(MISTAKE_CATEGORIES.at(-1)).toBe('other');
    expect(MistakeCategory.safeParse('spelling').success).toBe(false);
  });

  it('lets the text analysis produce only grammar and wording', () => {
    expect(MISTAKE_KINDS).toEqual(['grammar', 'wording', 'pronunciation']);
    expect(TEXT_MISTAKE_KINDS).toEqual(['grammar', 'wording']);
  });
});

describe('Correction (the card)', () => {
  it('accepts a card with its four lines', () => {
    expect(Correction.parse(CARD)).toEqual(CARD);
  });

  it.each(['said', 'wrong', 'corrected', 'natural', 'explanationVi'] as const)(
    'refuses an empty or too long %s',
    (field) => {
      expect(Correction.safeParse({ ...CARD, [field]: '   ' }).success).toBe(false);
      const tooLong = 'a'.repeat(MISTAKE_LIMITS[field].max + 1);
      expect(Correction.safeParse({ ...CARD, [field]: tooLong }).success).toBe(false);
    },
  );

  it('refuses an unknown kind or category and a non-UUID id', () => {
    expect(Correction.safeParse({ ...CARD, kind: 'spelling' }).success).toBe(false);
    expect(Correction.safeParse({ ...CARD, category: 'spelling' }).success).toBe(false);
    expect(Correction.safeParse({ ...CARD, id: 'abc' }).success).toBe(false);
  });
});

describe('Mistake and MistakeList', () => {
  it('adds the saved facts to a card', () => {
    expect(Mistake.parse(MISTAKE)).toEqual(MISTAKE);
    expect(Mistake.safeParse({ ...MISTAKE, mode: 'strict' }).success).toBe(false);
    expect(Mistake.safeParse({ ...MISTAKE, createdAt: 'yesterday' }).success).toBe(false);
  });

  it('lists the mistakes of one session, possibly none', () => {
    expect(MistakeList.parse({ sessionId: ID, mistakes: [MISTAKE] }).mistakes).toHaveLength(1);
    expect(MistakeList.parse({ sessionId: ID, mistakes: [] }).mistakes).toEqual([]);
  });
});

describe('CorrectionsEvent', () => {
  it('parses the shared fixture', () => {
    const file = join(
      import.meta.dirname,
      '..',
      'fixtures',
      'corrections',
      'corrections-event.json',
    );
    const event = CorrectionsEvent.parse(JSON.parse(readFileSync(file, 'utf8')));
    expect(event.cards[0]?.corrected).toBe('Yesterday I went to the supermarket.');
    expect(event.hiddenCount).toBe(0);
  });

  it('carries up to 3 cards, up to 2 doubts and a hidden count', () => {
    const card = (i: number) => ({ ...CARD, id: `0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c1${i}` });
    const ok = { messageId: MESSAGE_ID, cards: [card(1), card(2), card(3)], hiddenCount: 2 };
    expect(MAX_CARDS_ACCURACY_FIRST).toBe(3);
    expect(CorrectionsEvent.safeParse(ok).success).toBe(true);
    expect(CorrectionsEvent.parse(ok).doubts).toEqual([]);
    expect(CorrectionsEvent.safeParse({ ...ok, cards: [], doubts: ['a', 'b'] }).success).toBe(true);
    expect(CorrectionsEvent.safeParse({ ...ok, doubts: ['a', 'b', 'c'] }).success).toBe(false);
    expect(CorrectionsEvent.safeParse({ ...ok, cards: [...ok.cards, card(4)] }).success).toBe(
      false,
    );
    expect(CorrectionsEvent.safeParse({ ...ok, hiddenCount: -1 }).success).toBe(false);
  });
});

describe('corrections on the conversation contracts (T030)', () => {
  const EVENT = { messageId: MESSAGE_ID, cards: [CARD], hiddenCount: 0, doubts: [] };
  const MESSAGE = {
    id: MESSAGE_ID,
    seq: 2,
    author: 'learner',
    content: 'Yesterday I go to the supermarket.',
    state: 'complete',
    createdAt: '2026-12-05T08:00:01.000Z',
  };

  it('a message has no cards unless it carries some', () => {
    expect(Message.parse(MESSAGE).corrections).toEqual([]);
    expect(Message.parse({ ...MESSAGE, corrections: [CARD] }).corrections).toHaveLength(1);
    expect(Message.safeParse({ ...MESSAGE, corrections: [{ ...CARD, said: '' }] }).success).toBe(
      false,
    );
  });

  it('the turn stream has a corrections event with the cards payload', () => {
    expect(TURN_STREAM_EVENTS.CORRECTIONS).toBe('corrections');
    expect(TurnStreamEvent.parse({ event: 'corrections', data: EVENT }).event).toBe('corrections');
    expect(
      TurnStreamEvent.safeParse({ event: 'corrections', data: { ...EVENT, cards: [{}] } }).success,
    ).toBe(false);
  });

  it('the socket has reply:corrections for the session, carrying the same payload', () => {
    expect(SERVER_EVENTS.REPLY_CORRECTIONS).toBe('reply:corrections');
    const payload = { sessionId: ID, ...EVENT };
    expect(ServerPayloads[SERVER_EVENTS.REPLY_CORRECTIONS].parse(payload).cards).toHaveLength(1);
    expect(ServerPayloads[SERVER_EVENTS.REPLY_CORRECTIONS].safeParse({ ...EVENT }).success).toBe(
      false,
    );
  });
});
