import type { TargetWord } from '@echo-lingo/contracts';

import { TargetWordMatcher } from '../src/vocabulary/target-word-matcher';

import fixture from './fixtures/target-words.json';

// T035 (feature 005, US2, SC-004): 100 % accuracy on the 100-sentence target-word fixture.

interface MatcherCase {
  id: number;
  category: string;
  sentence: string;
  targetWords: TargetWord[];
  expected: string[];
}

describe('TargetWordMatcher (SC-004)', () => {
  const matcher = new TargetWordMatcher();
  const cases = fixture.cases as MatcherCase[];

  it('has 100 sentences in the fixture', () => {
    expect(cases).toHaveLength(100);
  });

  it.each(cases)('#$id [$category]: $sentence', ({ sentence, targetWords, expected }) => {
    expect(matcher.match(sentence, targetWords)).toEqual(expected);
  });
});
