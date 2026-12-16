// T058 (feature 012, SC-001, research R8): the pure parts of the accuracy measurement of corrections.
// `eval-corrections.mjs` sends the keyed sentences to the real stack; this file decides what counts
// as a hit, computes the rates and writes the section of docs/metrics.md.

/** A sentence in the form two people would call "the same": case, spacing, quotes and the final mark ignored. */
export function normaliseAnswer(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/u, '')
    .trim()
    .toLowerCase();
}

/** Whether `corrected` is one of the accepted answers (R8: several answers can be right). */
export function isHit(corrected, accepted) {
  const wanted = new Set(accepted.map(normaliseAnswer));
  return wanted.has(normaliseAnswer(corrected));
}

/**
 * `outcomes[i]` answers `set.sentences[i]`: `{ cards: [{ corrected }] }` (empty when no card was
 * shown) or `{ failed: 'CODE' }` when the turn or the analysis gave nothing usable.
 * A mistaken sentence is a hit when any card has an accepted correction; a correct sentence is a
 * false alarm when it received any card. A failed turn counts as a miss, never as a hit.
 */
export function scoreOutcomes(set, outcomes) {
  const mistaken = { total: 0, hits: 0, misses: [] };
  const correct = { total: 0, falseAlarms: 0, alarms: [] };
  let failed = 0;
  set.sentences.forEach((item, index) => {
    const outcome = outcomes[index] ?? { failed: 'MISSING' };
    const cards = outcome.failed ? [] : (outcome.cards ?? []);
    if (outcome.failed) failed += 1;
    if (item.kind === 'none') {
      correct.total += 1;
      if (cards.length > 0) {
        correct.falseAlarms += 1;
        correct.alarms.push({ sentence: item.sentence, corrected: cards.map((c) => c.corrected) });
      }
      return;
    }
    mistaken.total += 1;
    if (cards.some((card) => isHit(card.corrected, item.acceptedCorrections))) mistaken.hits += 1;
    else {
      mistaken.misses.push({
        sentence: item.sentence,
        level: item.level,
        accepted: item.acceptedCorrections,
        got: outcome.failed ? [`(failed: ${outcome.failed})`] : cards.map((c) => c.corrected),
      });
    }
  });
  const rate = (part, whole) => (whole === 0 ? 0 : part / whole);
  return {
    mistaken: { ...mistaken, rate: rate(mistaken.hits, mistaken.total) },
    correct: { ...correct, rate: rate(correct.falseAlarms, correct.total) },
    failed,
  };
}

/** SC-001: at least 80 % of the mistaken sentences corrected, at most 5 of the correct ones touched. */
export function meetsTarget(report) {
  return report.mistaken.rate >= 0.8 && report.correct.falseAlarms <= 5;
}

const percent = (value) => `${(value * 100).toFixed(0)} %`;

/** The Markdown section for docs/metrics.md, with every miss and false alarm listed for review. */
export function renderSection(report, { date, model = 'the configured model' }) {
  const lines = [
    '## Feature 012 — correction accuracy (SC-001)',
    '',
    `Measured ${date} with ${model}, Accuracy First on the real stack (\`node scripts/eval-corrections.mjs\`).`,
    '',
    '| Measure | Result | Target |',
    '| --- | --- | --- |',
    `| Mistaken sentences given an accepted correction | ${report.mistaken.hits} of ${report.mistaken.total} (${percent(report.mistaken.rate)}) | at least 80 % |`,
    `| Correct sentences that got a correction | ${report.correct.falseAlarms} of ${report.correct.total} (${percent(report.correct.rate)}) | at most 5 (10 %) |`,
    `| Turns that failed (counted as misses) | ${report.failed} | 0 |`,
    `| SC-001 | ${meetsTarget(report) ? 'met' : 'not met'} | |`,
    '',
    'Misses (a person reviews each: a different but right correction is a hit by hand):',
    '',
  ];
  if (report.mistaken.misses.length === 0) lines.push('None.');
  for (const miss of report.mistaken.misses) {
    lines.push(
      `- ${miss.level} "${miss.sentence}" — got ${quoteList(miss.got)}; accepted ${quoteList(miss.accepted)}`,
    );
  }
  lines.push('', 'Correct sentences that received a correction:', '');
  if (report.correct.alarms.length === 0) lines.push('None.');
  for (const alarm of report.correct.alarms) {
    lines.push(`- "${alarm.sentence}" — got ${quoteList(alarm.corrected)}`);
  }
  return `${lines.join('\n')}\n`;
}

function quoteList(items) {
  return items.length === 0 ? 'nothing' : items.map((item) => `"${item}"`).join(' / ');
}

/** `doc` with the section that starts at `## <heading>` replaced (or appended when it is not there). */
export function replaceSection(doc, section) {
  const heading = section.split('\n', 1)[0];
  const start = doc.indexOf(`\n${heading}\n`);
  if (start === -1) return `${doc.trimEnd()}\n\n${section}`;
  const from = start + 1;
  const next = doc.indexOf('\n## ', from + heading.length);
  const tail = next === -1 ? '' : `\n${doc.slice(next + 1)}`;
  return `${doc.slice(0, from)}${section}${tail}`;
}
