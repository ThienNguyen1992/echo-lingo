// T076 (feature 007, SC-002): pure scoring and report formatting for the 30-sentence picture
// intent evaluation set (`image-intent-set.json`).

/**
 * `outcomes[i]` answers `set.sentences[i]`: `{ shown: boolean }` (whether `show_image` ran /
 * pictures appeared) or `{ failed: 'CODE' }`. Failed turns count as not shown.
 */
export function scoreImageIntent(set, outcomes) {
  const count = { truePositive: 0, falsePositive: 0, falseNegative: 0, trueNegative: 0 };
  const misses = [];
  const falseShows = [];
  let failed = 0;

  set.sentences.forEach((item, index) => {
    const out = outcomes[index] ?? { failed: 'MISSING' };
    if (out.failed) failed += 1;
    const shown = !out.failed && out.shown === true;
    if (item.wants && shown) count.truePositive += 1;
    else if (item.wants) {
      count.falseNegative += 1;
      misses.push({ sentence: item.sentence, language: item.language, failed: out.failed ?? null });
    } else if (shown) {
      count.falsePositive += 1;
      falseShows.push({ sentence: item.sentence, language: item.language });
    } else count.trueNegative += 1;
  });

  const wants = count.truePositive + count.falseNegative;
  const ordinary = count.trueNegative + count.falsePositive;
  return { ...count, wants, ordinary, failed, misses, falseShows };
}

/** SC-002: at least 8 of 10 place/object messages show a picture; at most 1 of 20 ordinary ones do. */
export function meetsTarget(report) {
  if (report.wants === 0 || report.ordinary === 0) return false;
  const wantOk = report.truePositive >= Math.ceil(report.wants * 0.8);
  const ordinaryLimit = report.ordinary >= 20 ? 1 : Math.floor(report.ordinary * 0.05);
  return wantOk && report.falsePositive <= ordinaryLimit;
}

/** Markdown section for docs/metrics.md. */
export function renderSection(report, { date, model = 'the configured model' }) {
  const lines = [
    '## Feature 007 — picture intent (SC-002)',
    '',
    `Measured ${date} with ${model} (\`node scripts/eval-image-intent.mjs\`).`,
    '',
    '| Measure | Result | Target |',
    '| --- | --- | --- |',
    `| Place / object sentences that showed a picture | ${report.truePositive} of ${report.wants} | at least 8 of 10 |`,
    `| Ordinary sentences that showed a picture | ${report.falsePositive} of ${report.ordinary} | at most 1 of 20 |`,
    `| Failed turns | ${report.failed} | 0 |`,
    `| SC-002 | ${meetsTarget(report) ? 'met' : 'not met'} | |`,
    '',
    'Place / object sentences with no picture:',
    '',
  ];
  if (report.misses.length === 0) lines.push('None.');
  for (const miss of report.misses) {
    lines.push(
      `- (${miss.language}) "${miss.sentence}"${miss.failed ? ` — failed: ${miss.failed}` : ''}`,
    );
  }
  lines.push('', 'Ordinary sentences that showed a picture:', '');
  if (report.falseShows.length === 0) lines.push('None.');
  for (const extra of report.falseShows) lines.push(`- (${extra.language}) "${extra.sentence}"`);
  return `${lines.join('\n')}\n`;
}
