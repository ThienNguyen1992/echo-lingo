export const FRESH_LIMIT_MS = 3_000;
export const CACHED_LIMIT_MS = 1_000;

/** Middle value of a non-empty numeric list, or `null` when empty. */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Counts tries that returned at least one card within `limitMs` and finds median/slowest times. */
export function summariseTries(tries, limitMs) {
  const answered = tries.filter(
    (item) => item.ok && item.cards > 0 && Number.isFinite(item.imagesMs),
  );
  const times = answered.map((item) => item.imagesMs);
  const withinLimit = times.filter((ms) => ms <= limitMs).length;
  return {
    tries: tries.length,
    answered: answered.length,
    withinLimit,
    medianMs: median(times),
    slowestMs: times.length === 0 ? null : Math.max(...times),
  };
}

/** Counts repeated provider image ids within `"another"` follow-up series. */
export function countRepeats(series) {
  let repeats = 0;
  for (const ids of series) {
    const seen = new Set();
    for (const id of ids) {
      if (seen.has(id)) repeats += 1;
      seen.add(id);
    }
  }
  return repeats;
}

/** SC-005: at least 9 of 10 tries within 3 s for new themes and within 1 s when cached. */
export function judgeSc005(fresh, cached) {
  if (fresh.tries === 0 || cached.tries === 0) return false;
  const minFresh = Math.ceil(fresh.tries * 0.9);
  const minCached = Math.ceil(cached.tries * 0.9);
  return fresh.withinLimit >= minFresh && cached.withinLimit >= minCached;
}

/** SC-006: repeat requests within 24 h trigger 0 upstream searches and 0 repeated photos. */
export function judgeSc006({ cachedTries, deltaSearches, repeats }) {
  return cachedTries > 0 && deltaSearches === 0 && repeats === 0;
}

/** Reads search and cache-hit counters from media-svc `GET /images/usage`. */
export async function fetchUsage(mediaUrl, fetchImpl = fetch) {
  const base = mediaUrl.replace(/\/$/, '');
  const response = await fetchImpl(`${base}/images/usage`);
  if (!response.ok) {
    throw new Error(`GET ${base}/images/usage -> ${response.status}`);
  }
  const data = await response.json();
  return {
    day: String(data.day ?? ''),
    searches: Number(data.searches ?? 0),
    cacheHits: Number(data.cacheHits ?? 0),
    unsplash: Number(data.unsplash ?? 0),
    pexels: Number(data.pexels ?? 0),
  };
}

/** Runs `work()` and returns `{ result, deltaSearches, deltaCacheHits, before, after }`. */
export async function measureUsageDelta(mediaUrl, work, fetchImpl = fetch) {
  const before = await fetchUsage(mediaUrl, fetchImpl);
  const result = await work();
  const after = await fetchUsage(mediaUrl, fetchImpl);
  return {
    result,
    before,
    after,
    deltaSearches: Math.max(0, after.searches - before.searches),
    deltaCacheHits: Math.max(0, after.cacheHits - before.cacheHits),
  };
}

function fmtMs(value) {
  return value === null ? 'n/a' : `${Math.round(value)} ms`;
}

/** Markdown report section for `docs/metrics.md` covering SC-005 and SC-006. */
export function renderSection({
  date,
  model = 'the configured model',
  fresh,
  cached,
  deltaSearches,
  deltaCacheHits,
  repeats,
  sc005,
  sc006,
}) {
  const lines = [
    '## Feature 007 — picture speed and reuse (SC-005, SC-006)',
    '',
    `Measured ${date} with ${model} on the local stack (\`node scripts/measure-images.mjs\`).`,
    '',
    '| Measure | Result | Target |',
    '| --- | --- | --- |',
    `| New theme within ${FRESH_LIMIT_MS} ms | ${fresh.withinLimit} of ${fresh.tries} (median ${fmtMs(fresh.medianMs)}, max ${fmtMs(fresh.slowestMs)}) | at least 9 of 10 |`,
    `| Cached theme within ${CACHED_LIMIT_MS} ms | ${cached.withinLimit} of ${cached.tries} (median ${fmtMs(cached.medianMs)}, max ${fmtMs(cached.slowestMs)}) | at least 9 of 10 |`,
    `| Upstream searches on cached repeats | ${deltaSearches} (cache hits +${deltaCacheHits}) | 0 |`,
    `| Repeated photos across "another" requests | ${repeats} | 0 |`,
    `| SC-005 | ${sc005 ? 'met' : 'not met'} | |`,
    `| SC-006 | ${sc006 ? 'met' : 'not met'} | |`,
  ];
  return `${lines.join('\n')}\n`;
}
