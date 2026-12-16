// T058 (feature 006, SC-001, research R9): the pure parts of the measurement of the video intent
// decision. `eval-video-intent.mjs` sends the labelled sentences to the real stack; this file counts
// what the partner did, computes precision and recall and writes the section of docs/metrics.md.

/**
 * `outcomes[i]` answers `set.sentences[i]`: `{ offered: boolean }` (the stored reply has a
 * `videoOffer`) or `{ failed: 'CODE' }` when the turn gave nothing usable. A failed turn counts as
 * "no offer": it is a miss for a sentence that wants a video and never a false offer.
 */
export function scoreIntent(set, outcomes) {
  const count = { truePositive: 0, falsePositive: 0, falseNegative: 0, trueNegative: 0 };
  const misses = [];
  const falseOffers = [];
  let failed = 0;
  set.sentences.forEach((item, index) => {
    const outcome = outcomes[index] ?? { failed: 'MISSING' };
    if (outcome.failed) failed += 1;
    const offered = !outcome.failed && outcome.offered === true;
    if (item.wants && offered) count.truePositive += 1;
    else if (item.wants) {
      count.falseNegative += 1;
      misses.push({ sentence: item.sentence, kind: item.kind, failed: outcome.failed ?? null });
    } else if (offered) {
      count.falsePositive += 1;
      falseOffers.push({ sentence: item.sentence, kind: item.kind });
    } else count.trueNegative += 1;
  });
  const rate = (part, whole) => (whole === 0 ? null : part / whole);
  return {
    ...count,
    wants: count.truePositive + count.falseNegative,
    offers: count.truePositive + count.falsePositive,
    recall: rate(count.truePositive, count.truePositive + count.falseNegative),
    precision: rate(count.truePositive, count.truePositive + count.falsePositive),
    failed,
    misses,
    falseOffers,
  };
}

/** SC-001: recall at least 85 % and precision at least 90 %. No offer at all has no precision, so it fails. */
export function meetsTarget(report) {
  return (
    report.recall !== null &&
    report.precision !== null &&
    report.recall >= 0.85 &&
    report.precision >= 0.9
  );
}

const percent = (value) => (value === null ? 'n/a' : `${(value * 100).toFixed(0)} %`);

/** The Markdown section for docs/metrics.md, with every miss and false offer listed for review. */
export function renderSection(report, { date, model = 'the configured model' }) {
  const lines = [
    '## Feature 006 — video intent (SC-001)',
    '',
    `Measured ${date} with ${model} on the real stack (\`node scripts/eval-video-intent.mjs\`): each of the 30 labelled sentences in a new conversation, an offer is a stored \`videoOffer\`.`,
    '',
    '| Measure | Result | Target |',
    '| --- | --- | --- |',
    `| Recall: sentences that want a video and got an offer | ${report.truePositive} of ${report.wants} (${percent(report.recall)}) | at least 85 % |`,
    `| Precision: offers made for a sentence that wants one | ${report.truePositive} of ${report.offers} (${percent(report.precision)}) | at least 90 % |`,
    `| Turns that failed (counted as no offer) | ${report.failed} | 0 |`,
    `| SC-001 | ${meetsTarget(report) ? 'met' : 'not met'} | |`,
    '',
    'Sentences that wanted a video and got no offer:',
    '',
  ];
  if (report.misses.length === 0) lines.push('None.');
  for (const miss of report.misses) {
    lines.push(
      `- (${miss.kind}) "${miss.sentence}"${miss.failed ? ` — failed: ${miss.failed}` : ''}`,
    );
  }
  lines.push('', 'Offers made for sentences that did not want a video:', '');
  if (report.falseOffers.length === 0) lines.push('None.');
  for (const offer of report.falseOffers) lines.push(`- (${offer.kind}) "${offer.sentence}"`);
  return `${lines.join('\n')}\n`;
}
