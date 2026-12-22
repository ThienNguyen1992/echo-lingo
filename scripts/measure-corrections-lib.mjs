// T059 (feature 012, SC-003): the pure parts of the timing measurement of corrections.

/** The median of a list of numbers; null when empty. */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** What one run measured: the median first reply word, and how fast the cards came. */
export function summariseRun(turns, { cardLimitMs = 4_000 } = {}) {
  const answered = turns.filter((turn) => turn.ok);
  const first = answered.map((turn) => turn.firstWordMs).filter((ms) => ms !== null);
  const withCards = answered.filter((turn) => turn.cardsMs !== null);
  return {
    turns: turns.length,
    answered: answered.length,
    medianFirstWordMs: median(first),
    cardTurns: withCards.length,
    medianCardMs: median(withCards.map((turn) => turn.cardsMs)),
    cardsWithinLimit: withCards.filter((turn) => turn.cardsMs <= cardLimitMs).length,
  };
}

/**
 * SC-003: the median first reply word differs by at most 0.5 s from the run without the analysis,
 * and a card comes within 4 s after the message in at least 9 of 10 messages (of those that
 * have a card).
 */
export function judgeSc003(withAnalysis, baseline) {
  const gap =
    withAnalysis.medianFirstWordMs !== null && baseline.medianFirstWordMs !== null
      ? withAnalysis.medianFirstWordMs - baseline.medianFirstWordMs
      : null;
  const cardShare =
    withAnalysis.cardTurns === 0 ? null : withAnalysis.cardsWithinLimit / withAnalysis.cardTurns;
  return {
    gapMs: gap,
    gapOk: gap !== null && Math.abs(gap) <= 500,
    cardShare,
    cardsOk: cardShare !== null && cardShare >= 0.9,
  };
}

const sec = (ms) => (ms === null ? 'n/a' : `${(ms / 1000).toFixed(2)} s`);

/** The Markdown section for docs/metrics.md. */
export function renderTimingSection(withAnalysis, baseline, { date, model }) {
  const verdict = judgeSc003(withAnalysis, baseline);
  const share =
    verdict.cardShare === null
      ? 'n/a'
      : `${withAnalysis.cardsWithinLimit} of ${withAnalysis.cardTurns}`;
  return [
    '## Feature 012 — time of the reply and of the cards (SC-003)',
    '',
    `Measured ${date} with ${model} on the local stack (\`node scripts/measure-corrections.mjs\`). The baseline run has the analysis cut after 1 s (\`CORRECTION_ANALYSIS_TIMEOUT_MS=1000\`).`,
    '',
    '| Measure | With the analysis | Baseline | Target |',
    '| --- | --- | --- | --- |',
    `| Median time to the first reply words | ${sec(withAnalysis.medianFirstWordMs)} | ${sec(baseline.medianFirstWordMs)} | difference at most 0.5 s |`,
    `| Difference | ${verdict.gapMs === null ? 'n/a' : `${(verdict.gapMs / 1000).toFixed(2)} s`} | | ${verdict.gapOk ? 'met' : 'not met'} |`,
    `| Median time to the cards | ${sec(withAnalysis.medianCardMs)} | | |`,
    `| Cards within 4 s of the message | ${share} | | at least 9 of 10 (${verdict.cardsOk ? 'met' : 'not met'}) |`,
    `| Turns answered | ${withAnalysis.answered} of ${withAnalysis.turns} | ${baseline.answered} of ${baseline.turns} | |`,
    '',
  ].join('\n');
}
