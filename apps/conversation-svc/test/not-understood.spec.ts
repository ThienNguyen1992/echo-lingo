import { isUnderstood } from '../src/speech/not-understood';
import { RepeatCounter } from '../src/speech/repeat-counter';
import {
  CLOSER_AFTER_ATTEMPTS,
  MOVE_CLOSER_PHRASE,
  pickRepeatPhrase,
  REPEAT_PHRASES,
} from '../src/speech/repeat-phrases';

// T057 (feature 004, US3): when a recording counts as "not understood", and the run of misses.

describe('isUnderstood', () => {
  it('is false for empty or blank text, whatever the confidence', () => {
    expect(isUnderstood({ text: '', confidence: 0.99 }, 0.35)).toBe(false);
    expect(isUnderstood({ text: '   ', confidence: 0.99 }, 0.35)).toBe(false);
  });

  it('is false under the threshold, true exactly at it and above', () => {
    expect(isUnderstood({ text: 'hello', confidence: 0.34 }, 0.35)).toBe(false);
    expect(isUnderstood({ text: 'hello', confidence: 0.35 }, 0.35)).toBe(true);
    expect(isUnderstood({ text: 'hello', confidence: 0.9 }, 0.35)).toBe(true);
  });

  it('follows the configured threshold', () => {
    expect(isUnderstood({ text: 'hello', confidence: 0.5 }, 0.6)).toBe(false);
    expect(isUnderstood({ text: 'hello', confidence: 0.5 }, 0)).toBe(true);
  });
});

describe('repeat phrases', () => {
  it('are six, at most two sentences each, and none blames the learner', () => {
    expect(REPEAT_PHRASES).toHaveLength(6);
    for (const phrase of [...REPEAT_PHRASES, MOVE_CLOSER_PHRASE]) {
      expect(phrase.split(/(?<=[.?!])\s+/).length).toBeLessThanOrEqual(2);
      expect(phrase).not.toMatch(/\byou (did|said) (it )?wrong|your fault/i);
    }
  });

  it('never repeats the previous phrase, whatever the random number', () => {
    for (const previous of REPEAT_PHRASES) {
      for (const random of [0, 0.2, 0.5, 0.99999]) {
        expect(pickRepeatPhrase(1, previous, () => random)).not.toBe(previous);
      }
    }
  });

  it('uses every phrase over the range of random numbers', () => {
    const seen = new Set(
      Array.from({ length: 60 }, (_, i) => pickRepeatPhrase(1, undefined, () => i / 60)),
    );
    expect(seen.size).toBe(REPEAT_PHRASES.length);
  });

  it('switches to the move-closer phrase from the third miss', () => {
    expect(CLOSER_AFTER_ATTEMPTS).toBe(3);
    expect(pickRepeatPhrase(2)).not.toBe(MOVE_CLOSER_PHRASE);
    expect(pickRepeatPhrase(3)).toBe(MOVE_CLOSER_PHRASE);
    expect(pickRepeatPhrase(7)).toBe(MOVE_CLOSER_PHRASE);
  });
});

describe('RepeatCounter', () => {
  it('counts misses in a row per session', () => {
    const counter = new RepeatCounter();
    expect(counter.fail('a').attempts).toBe(1);
    expect(counter.fail('a').attempts).toBe(2);
    expect(counter.fail('b').attempts).toBe(1);
    expect(counter.fail('a').attempts).toBe(3);
  });

  it('starts again after a reset (an understood or typed turn)', () => {
    const counter = new RepeatCounter();
    counter.fail('a');
    counter.fail('a');
    counter.reset('a');
    expect(counter.fail('a')).toEqual({ attempts: 1, previous: undefined });
  });

  it('remembers the phrase said last, until reset', () => {
    const counter = new RepeatCounter();
    counter.fail('a');
    counter.said('a', 'Sorry?');
    expect(counter.fail('a').previous).toBe('Sorry?');
    counter.reset('a');
    expect(counter.fail('a').previous).toBeUndefined();
  });

  it('forgets the oldest sessions when it grows past its limit', () => {
    const counter = new RepeatCounter();
    for (let i = 0; i < 5_001; i += 1) counter.fail(`s${i}`);
    expect(counter.fail('s0').attempts).toBe(1); // was forgotten
    expect(counter.fail('s5000').attempts).toBe(2); // still remembered
  });
});
