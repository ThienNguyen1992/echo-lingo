import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  canRetry,
  isCorrectAnswer,
  listeningScore,
  normalisePhrase,
  retriesText,
  targetsUsed,
} from './exercise.ts';

const here = dirname(fileURLToPath(import.meta.url));
const question = { correctIndex: 1, options: ['a', 'b', 'c'] };

describe('exercise helpers', () => {
  it('have no imports so node --test loads them standalone', () => {
    const source = readFileSync(join(here, 'exercise.ts'), 'utf8');
    assert.equal(/^\s*import\s+/m.test(source), false);
  });

  it('checks a listening answer at once against the right option', () => {
    assert.equal(isCorrectAnswer(question, 1), true);
    assert.equal(isCorrectAnswer(question, 0), false);
    assert.equal(isCorrectAnswer(question, 2), false);
  });

  it('treats an index that is not a valid option as wrong', () => {
    for (const bad of [-1, 3, 1.5, Number.NaN]) assert.equal(isCorrectAnswer(question, bad), false);
  });

  it('counts answered and right questions, ignoring the ones not answered yet', () => {
    const questions = [question, question, question];
    assert.deepEqual(listeningScore(questions, []), { answered: 0, correct: 0, total: 3 });
    assert.deepEqual(listeningScore(questions, [1, undefined, 0]), {
      answered: 2,
      correct: 1,
      total: 3,
    });
    assert.deepEqual(listeningScore(questions, [1, 1, 1]), { answered: 3, correct: 3, total: 3 });
  });

  it('normalises phrases: case, spaces, ends and curly quotes', () => {
    assert.equal(normalisePhrase('  Pick   UP! '), 'pick up');
    assert.equal(normalisePhrase('“I’m fine.”'), "i'm fine");
  });

  it('finds the target phrases a typed answer uses, as whole words', () => {
    const targets = ['pick up', 'Yesterday I went to the supermarket.', 'fresh produce'];
    const uses = targetsUsed(
      'Yesterday I went to the supermarket, and I will pick up some milk.',
      targets,
    );
    assert.deepEqual(
      uses.map((u) => u.used),
      [true, true, false],
    );
    // A phrase inside a longer word is not a use: "pick up" is not in "pickups".
    assert.equal(targetsUsed('I like pickups', ['pick up'])[0].used, false);
    assert.equal(targetsUsed('', ['pick up'])[0].used, false);
    assert.equal(targetsUsed('anything', [''])[0].used, false);
  });

  it('says how many tries are left and when the button is gone', () => {
    assert.equal(retriesText(3), 'Còn 3 lần thử lại.');
    assert.equal(retriesText(1), 'Còn 1 lần thử lại.');
    assert.equal(retriesText(0), 'Đã hết lượt thử lại cho báo cáo này.');
    assert.equal(canRetry(2), true);
    assert.equal(canRetry(0), false);
    assert.equal(canRetry(-1), false);
  });
});
