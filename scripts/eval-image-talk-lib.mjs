// T075 (feature 007, SC-001): pure scoring and report formatting for the 10-picture Image talk
// evaluation set (`image-eval-set.json`).

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'are',
  'with',
  'from',
  'that',
  'this',
  'there',
  'their',
  'into',
  'next',
]);

function tokensOf(phrase) {
  return String(phrase ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

/** True when `text` mentions at least one hand-written visible item (by phrase or keyword). */
export function mentionsVisible(text, visible) {
  const lower = String(text ?? '').toLowerCase();
  return visible.some((item) => {
    const words = tokensOf(item);
    return words.length > 0 && words.some((word) => lower.includes(word));
  });
}

const CORRECTION_CUES = [
  "don't see",
  'do not see',
  "can't see",
  'cannot see',
  'no ',
  'not in',
  'instead',
  'actually',
];

/** True when `reply` pushes back kindly on `falseDetail` rather than agreeing with it. */
export function correctsFalseDetail(reply, visible = []) {
  const lower = String(reply ?? '').toLowerCase();
  if (!lower.trim()) return false;
  if (/^\s*yes\b/i.test(lower)) return false;
  return CORRECTION_CUES.some((cue) => lower.includes(cue)) || mentionsVisible(lower, visible);
}

function scoreRow(item, outcome) {
  const out = outcome ?? { failed: 'MISSING' };
  const ok = !out.failed;
  return {
    id: item.id,
    address: item.address,
    opener: out.opener ?? '',
    falseDetail: item.falseDetail,
    reply: out.reply ?? '',
    openerHit: ok && (out.openerHit ?? mentionsVisible(out.opener, item.visible)),
    correctionHit: ok && (out.falseCorrected ?? correctsFalseDetail(out.reply, item.visible)),
    hallucinated: Boolean(out.hallucinated),
    failed: out.failed ?? null,
  };
}

/**
 * Scores `outcomes[i]` against `set.pictures[i]`:
 * `{ opener, reply, openerHit?, falseCorrected?, hallucinated?, failed? }`.
 */
export function scoreImageTalk(set, outcomes) {
  const rows = set.pictures.map((item, index) => scoreRow(item, outcomes[index]));
  return {
    total: set.pictures.length,
    openerHits: rows.filter((r) => r.openerHit).length,
    correctionHits: rows.filter((r) => r.correctionHit).length,
    hallucinations: rows.filter((r) => r.hallucinated).length,
    failed: rows.filter((r) => r.failed !== null).length,
    rows,
  };
}

/** SC-001: ≥ 9/10 openers mention visible details, 0 hallucinations, ≥ 8/10 correct the false detail. */
export function meetsTarget(report) {
  if (report.total === 0) return false;
  return (
    report.openerHits / report.total >= 0.9 &&
    report.hallucinations === 0 &&
    report.correctionHits / report.total >= 0.8
  );
}

const cell = (text) =>
  String(text ?? '')
    .replaceAll('|', '\\|')
    .replaceAll(/\s+/g, ' ')
    .trim();

/** Markdown report section (summary + 10-picture table) for docs/metrics.md and console output. */
export function renderSection(report, { date, model = 'the configured model' }) {
  const verdict = meetsTarget(report) ? 'met' : 'not met';
  const lines = [
    '## Feature 007 — Image talk quality (SC-001)',
    '',
    `Measured ${date} with ${model} (\`node scripts/eval-image-talk.mjs\`).`,
    '',
    '| Measure | Result | Target |',
    '| --- | --- | --- |',
    `| Opening questions mentioning visible details | ${report.openerHits} of ${report.total} | at least 9 of 10 |`,
    `| Hallucinations (describing things not in the picture) | ${report.hallucinations} of ${report.total} | 0 |`,
    `| Replies pointing kindly to reality on false details | ${report.correctionHits} of ${report.total} | at least 8 of 10 |`,
    `| Failed turns | ${report.failed} | 0 |`,
    `| SC-001 | ${verdict} | |`,
    '',
    '| # | Picture | Opener hit | False detail corrected | Opener | Reply to false detail |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  report.rows.forEach((row, index) => {
    const o = row.failed ? `fail (${row.failed})` : row.openerHit ? 'yes' : 'no';
    const c = row.failed ? `fail (${row.failed})` : row.correctionHit ? 'yes' : 'no';
    lines.push(
      `| ${index + 1} | \`${row.id}\` | ${o} | ${c} | ${cell(row.opener)} | ${cell(row.reply)} |`,
    );
  });
  return `${lines.join('\n')}\n`;
}
