// Pure helpers of scripts/measure-pronunciation.mjs (feature 008, T088), kept apart so
// `node --test` can check them without a running service.
import { extname } from 'node:path';

export const CLIP_TYPES = {
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
};

/**
 * A clip is named `<sentenceId>.<ext>` or `<sentenceId>__<note>.<ext>` (the note says what the
 * speaker did: `th-sounds-01__correct.wav`, `th-sounds-01__think-as-tink.wav`).
 * Returns null for a file that is not an audio clip.
 */
export function parseClipName(fileName) {
  const type = CLIP_TYPES[extname(fileName).toLowerCase()];
  if (!type) return null;
  const stem = fileName.slice(0, fileName.length - extname(fileName).length);
  const [sentenceId, ...note] = stem.split('__');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*-\d{2}$/.test(sentenceId)) return null;
  return { sentenceId, note: note.join('__'), type };
}

/** The p-th percentile (0-100) by the nearest-rank rule; null for an empty list. */
export function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

/** min, median, p95 and max of a list of numbers; null when there is nothing to summarise. */
export function summarise(values) {
  if (values.length === 0) return null;
  return {
    count: values.length,
    min: Math.min(...values),
    median: percentile(values, 50),
    p95: percentile(values, 95),
    max: Math.max(...values),
  };
}

/** One row of the report for an answered `/assess` (timings come from the service itself). */
export function rowOf(clip, file, wallMs, answer) {
  const timings = answer?.timingsMs ?? {};
  return {
    file,
    sentenceId: clip.sentenceId,
    note: clip.note,
    quality: answer?.quality ?? 'error',
    overall: answer?.overall ?? null,
    decodeMs: timings.decode ?? null,
    assessMs: timings.assess ?? null,
    referenceMs: timings.reference ?? null,
    wallMs,
  };
}

/** Summaries of every timing column, ignoring rows that have none (failed calls). */
export function summariseRows(rows) {
  const column = (name) => rows.map((row) => row[name]).filter((value) => value !== null);
  return {
    decodeMs: summarise(column('decodeMs')),
    assessMs: summarise(column('assessMs')),
    referenceMs: summarise(column('referenceMs')),
    wallMs: summarise(column('wallMs')),
    failed: rows.filter((row) => row.quality === 'error').length,
    unusable: rows.filter((row) => row.quality === 'unusable').length,
  };
}

/** `1234.5` -> "1.2 s" for the printed table. */
export const seconds = (ms) => (ms === null ? '-' : `${(ms / 1000).toFixed(1)} s`);

/** Bytes -> "1.23 GB" for the peak memory line. */
export function gigabytes(bytes) {
  return bytes === null ? 'unknown' : `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
