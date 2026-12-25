import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DIFFERENT_SENTENCE, sayAgainOutcome } from './say-again-outcome.ts';

// T052 (feature 012, FR-023, FR-024): what the learner is told after saying the sentence again.

const OK = { quality: 'ok', reasons: [], overall: 91, matchesSentence: true };

describe('sayAgainOutcome', () => {
  it('confirms the right sentence with its score and a label', () => {
    const outcome = sayAgainOutcome(OK);
    assert.equal(outcome.kind, 'confirmed');
    assert.equal(outcome.overall, 91);
    assert.equal(outcome.label, 'Tốt');
    assert.equal(outcome.tone, 'good');
    assert.equal(outcome.note, null);
  });

  it('labels a middling and a low score', () => {
    assert.equal(sayAgainOutcome({ ...OK, overall: 65 }).label, 'Khá');
    assert.equal(sayAgainOutcome({ ...OK, overall: 40 }).label, 'Cần cải thiện');
  });

  it('adds the note about a noisy recording to a confirmed answer', () => {
    const outcome = sayAgainOutcome({ ...OK, quality: 'warning' });
    assert.equal(outcome.kind, 'confirmed');
    assert.match(outcome.note, /ồn/);
  });

  it('never gives a score for a different sentence, even when the engine scored it', () => {
    const outcome = sayAgainOutcome({ ...OK, matchesSentence: false });
    assert.deepEqual(outcome, { kind: 'different', message: DIFFERENT_SENTENCE });
    assert.equal('overall' in outcome, false);
  });

  it('asks to record again when there was no usable sound', () => {
    const outcome = sayAgainOutcome({
      quality: 'unusable',
      reasons: ['silent'],
      overall: null,
      matchesSentence: false,
    });
    assert.equal(outcome.kind, 'unusable');
    assert.match(outcome.message, /\S/);
  });

  it('treats an answer without an overall score as unusable, never a made-up score', () => {
    const outcome = sayAgainOutcome({ ...OK, overall: null });
    assert.equal(outcome.kind, 'unusable');
  });
});
