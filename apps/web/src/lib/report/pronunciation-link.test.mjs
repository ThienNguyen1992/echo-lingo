import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildPronunciationPracticeUrl,
  MAX_PRACTICE_TEXT_LENGTH,
  parsePracticeSentenceParam,
} from './pronunciation-link.ts';

describe('pronunciation-link URL helper (FB-24)', () => {
  it('builds an escaped /pronunciation?text=... URL and round-trips special characters', () => {
    const sentence = '  Wait, what & why did you say "A + B = C"?  ';
    const href = buildPronunciationPracticeUrl(sentence);
    assert.ok(href?.startsWith('/pronunciation?text='));
    assert.ok(!href?.includes('&why'));
    const parsed = new URL(`http://localhost${href}`);
    assert.equal(parsed.pathname, '/pronunciation');
    assert.equal(
      parsePracticeSentenceParam(parsed.searchParams.get('text')),
      'Wait, what & why did you say "A + B = C"?',
    );
  });

  it('returns null for blank or whitespace-only sentences', () => {
    assert.equal(buildPronunciationPracticeUrl(''), null);
    assert.equal(buildPronunciationPracticeUrl('   \n\t  '), null);
    assert.equal(parsePracticeSentenceParam('   '), null);
    assert.equal(parsePracticeSentenceParam(undefined), null);
  });

  it('caps overly long sentences cleanly and parser refuses oversized params', () => {
    const long = `${'word '.repeat(80)}end`;
    const href = buildPronunciationPracticeUrl(long);
    assert.ok(href);
    const param = new URL(`http://localhost${href}`).searchParams.get('text');
    assert.ok(param && param.length <= MAX_PRACTICE_TEXT_LENGTH);
    assert.equal(parsePracticeSentenceParam(param), param);
    assert.equal(parsePracticeSentenceParam('a'.repeat(MAX_PRACTICE_TEXT_LENGTH + 1)), null);
  });
});
