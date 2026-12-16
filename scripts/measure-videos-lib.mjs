// T059 (feature 006, SC-005): the pure parts of the timing measurement of the video cards.
// `measure-videos.mjs` times the stack; this file summarises the tries, judges SC-005 and writes the
// section of docs/metrics.md.

/** The median of a list of numbers; null when empty. */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * What one series of tries measured. Each try is `{ ok, videosMs }`: the time from "yes" to the
 * `videos` event, null when no cards came. A try without cards counts as too slow, never as fast.
 */
export function summariseTries(tries, limitMs) {
  const times = tries.filter((t) => t.ok && t.videosMs !== null).map((t) => t.videosMs);
  return {
    tries: tries.length,
    withCards: times.length,
    medianMs: median(times),
    maxMs: times.length === 0 ? null : Math.max(...times),
    withinLimit: times.filter((ms) => ms <= limitMs).length,
    limitMs,
  };
}

/**
 * SC-005: cards within 3 s in at least 9 of 10 tries when the topic is new, and within 1 s when it
 * was searched before (also at least 9 of 10; the criterion gives no count for the second case, so
 * the same share is used).
 */
export function judgeSc005(fresh, cached) {
  const share = (series) => (series.tries === 0 ? 0 : series.withinLimit / series.tries);
  return {
    freshShare: share(fresh),
    cachedShare: share(cached),
    freshOk: share(fresh) >= 0.9,
    cachedOk: share(cached) >= 0.9,
  };
}

const sec = (ms) => (ms === null ? 'n/a' : `${(ms / 1000).toFixed(2)} s`);

/** The Markdown section for docs/metrics.md. */
export function renderTimingSection(fresh, cached, { date, model, source }) {
  const verdict = judgeSc005(fresh, cached);
  const row = (label, series, ok) =>
    `| ${label} | ${series.withinLimit} of ${series.tries} within ${sec(series.limitMs)} | ${sec(series.medianMs)} | ${sec(series.maxMs)} | ${ok ? 'met' : 'not met'} |`;
  return [
    '## Feature 006 — time to the video cards (SC-005)',
    '',
    `Measured ${date} with ${model} and ${source} on the local stack (\`node scripts/measure-videos.mjs\`): the time from the learner's "yes" to the first \`reply:videos\` event.`,
    '',
    '| Topic | Tries within the limit | Median | Slowest | Target (9 of 10) |',
    '| --- | --- | --- | --- | --- |',
    row('New (never searched)', fresh, verdict.freshOk),
    row('Searched before (cache)', cached, verdict.cachedOk),
    '',
    `SC-005: ${verdict.freshOk && verdict.cachedOk ? 'met' : 'not met'}`,
    '',
  ].join('\n');
}
