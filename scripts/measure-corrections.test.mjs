import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  judgeSc003,
  median,
  renderTimingSection,
  summariseRun,
} from './measure-corrections-lib.mjs';

// T059 (feature 012, SC-003): the pure parts of the timing measurement.

const turn = (firstWordMs, cardsMs = null, ok = true) => ({ ok, firstWordMs, cardsMs });

describe('median', () => {
  it('takes the middle, or the mean of the two middle ones', () => {
    assert.equal(median([3, 1, 2]), 2);
    assert.equal(median([4, 1, 3, 2]), 2.5);
    assert.equal(median([]), null);
  });
});

describe('summariseRun', () => {
  it('uses answered turns only and counts the cards within the limit', () => {
    const run = summariseRun([
      turn(800, 1500),
      turn(900, 3900),
      turn(1000, 4100),
      turn(5000, null, false),
      turn(700),
    ]);
    assert.equal(run.turns, 5);
    assert.equal(run.answered, 4);
    assert.equal(run.medianFirstWordMs, 850);
    assert.equal(run.cardTurns, 3);
    assert.equal(run.cardsWithinLimit, 2);
    assert.equal(run.medianCardMs, 3900);
  });

  it('copes with a run in which nothing was answered', () => {
    const run = summariseRun([turn(null, null, false)]);
    assert.equal(run.medianFirstWordMs, null);
    assert.equal(run.cardTurns, 0);
  });
});

describe('judgeSc003', () => {
  const run = (medianFirstWordMs, cardTurns, cardsWithinLimit) => ({
    medianFirstWordMs,
    cardTurns,
    cardsWithinLimit,
  });

  it('is met within half a second and with 9 of 10 cards in time', () => {
    const verdict = judgeSc003(run(1300, 10, 9), run(1000, 0, 0));
    assert.equal(verdict.gapMs, 300);
    assert.equal(verdict.gapOk, true);
    assert.equal(verdict.cardsOk, true);
  });

  it('is not met when the reply is slower by more than half a second, or cards are late', () => {
    assert.equal(judgeSc003(run(1600, 10, 10), run(1000, 0, 0)).gapOk, false);
    assert.equal(judgeSc003(run(1000, 10, 8), run(1000, 0, 0)).cardsOk, false);
  });

  it('is not met when there is nothing to compare', () => {
    const verdict = judgeSc003(run(null, 0, 0), run(1000, 0, 0));
    assert.equal(verdict.gapOk, false);
    assert.equal(verdict.cardsOk, false);
  });
});

describe('renderTimingSection', () => {
  it('writes the heading, both medians and the verdicts', () => {
    const text = renderTimingSection(
      {
        medianFirstWordMs: 1200,
        medianCardMs: 2500,
        cardTurns: 10,
        cardsWithinLimit: 9,
        answered: 10,
        turns: 10,
      },
      {
        medianFirstWordMs: 1000,
        medianCardMs: null,
        cardTurns: 0,
        cardsWithinLimit: 0,
        answered: 10,
        turns: 10,
      },
      { date: '2026-12-20', model: 'model-x' },
    );
    assert.match(text, /^## Feature 012 — time of the reply and of the cards \(SC-003\)/);
    assert.match(text, /1\.20 s \| 1\.00 s/);
    assert.match(text, /9 of 10/);
  });
});
