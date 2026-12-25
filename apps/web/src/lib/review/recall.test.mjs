import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  answersMatch,
  checkRecallAnswer,
  describeCard,
  needsTyping,
  normaliseAnswer,
  suggestedRating,
} from './recall.ts';

const here = dirname(fileURLToPath(import.meta.url));

describe('recall helpers (T014)', () => {
  it('has no imports so node --test loads it standalone', () => {
    const source = readFileSync(join(here, 'recall.ts'), 'utf8');
    assert.equal(/^\s*import\s+/m.test(source), false);
    assert.equal(/\brequire\(/.test(source), false);
  });

  it('chooses front, expected answer, and typing requirement for mistake and word cards (R4)', () => {
    const grammarMistake = {
      kind: 'mistake',
      group: 'grammar',
      prompt: 'Yesterday I go home.',
      answer: 'Yesterday I went home.',
    };
    assert.equal(needsTyping(grammarMistake), true);
    assert.deepEqual(describeCard(grammarMistake), {
      needsTyping: true,
      frontText: 'Yesterday I go home.',
      expectedText: 'Yesterday I went home.',
      speechText: 'Yesterday I went home.',
    });

    const wordCard = {
      kind: 'word',
      group: 'vocabulary',
      prompt: 'take off',
      answer: 'cất cánh',
    };
    assert.equal(needsTyping(wordCard), true);
    assert.deepEqual(describeCard(wordCard), {
      needsTyping: true,
      frontText: 'cất cánh',
      expectedText: 'take off',
      speechText: 'take off',
    });
  });

  it('disables typing for pronunciation cards (R4, FR-010)', () => {
    const pronCard = {
      kind: 'mistake',
      group: 'pronunciation',
      prompt: 'think',
      answer: 'I think so.',
    };
    assert.equal(needsTyping(pronCard), false);
    assert.deepEqual(describeCard(pronCard), {
      needsTyping: false,
      frontText: 'I think so.',
      expectedText: 'I think so.',
      speechText: 'I think so.',
    });
  });
});

describe('recall matching and rating suggestions (T014)', () => {
  it('normalises capitals, extra spaces, curly quotes, and end punctuation only (FR-009)', () => {
    assert.equal(normaliseAnswer('  “Yesterday   I WENT home!”  '), 'yesterday i went home');
    assert.equal(answersMatch('  yesterday   i went home  ', 'Yesterday I went home.'), true);
    assert.equal(answersMatch('don’t worry', "Don't worry!"), true);
    assert.equal(answersMatch('I go home', 'I went home'), false);
    assert.equal(answersMatch('went I home', 'I went home'), false);
    assert.equal(answersMatch('', 'hello'), false);
  });

  it('suggests Good (3) when matched and Again (1) when wrong', () => {
    assert.equal(suggestedRating(true), 3);
    assert.equal(suggestedRating(false), 1);

    const card = {
      kind: 'phrase',
      group: 'expression',
      prompt: 'Sounds good to me',
      answer: 'Nghe ổn đấy',
    };
    assert.deepEqual(checkRecallAnswer(card, '  sounds GOOD to me. '), {
      matched: true,
      suggestedRating: 3,
    });
    assert.deepEqual(checkRecallAnswer(card, 'Sound good'), {
      matched: false,
      suggestedRating: 1,
    });
  });
});
