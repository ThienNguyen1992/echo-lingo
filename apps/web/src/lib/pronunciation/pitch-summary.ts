/**
 * The pitch lines for the chart and the sentence that explains them (feature 008, FR-008, FR-009).
 * No imports, so `node --test` can load it.
 *
 * A learner and the model voice rarely sit at the same height (a man and a woman, say), so each
 * line is drawn in semitones above or below its own median: the chart compares the *shape* of the
 * intonation, which is what the learner can change.
 */
export interface PitchPoint {
  t: number;
  hz: number | null;
}
export interface RelativePoint {
  t: number;
  /** Semitones above (+) or below (−) the speaker's own median; null where the voice is unvoiced. */
  st: number | null;
}

export const MIN_VOICED_POINTS = 3;
/** Wider than this many times the model's swing is "more movement", narrower than its inverse "less". */
const SWING_LOW = 0.6;
const SWING_HIGH = 1.6;

const voicedValues = (points: readonly PitchPoint[]): number[] =>
  points.flatMap((p) => (p.hz !== null && p.hz > 0 ? [p.hz] : []));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

/** True when the line has enough voiced points to say anything about it. */
export function isMeasurable(points: readonly PitchPoint[] | null | undefined): boolean {
  return !!points && voicedValues(points).length >= MIN_VOICED_POINTS;
}

export function toSemitones(points: readonly PitchPoint[]): RelativePoint[] {
  const voiced = voicedValues(points);
  if (voiced.length === 0) return points.map((p) => ({ t: p.t, st: null }));
  const centre = median(voiced);
  return points.map((p) => ({
    t: p.t,
    st: p.hz !== null && p.hz > 0 ? Math.round(12 * Math.log2(p.hz / centre) * 10) / 10 : null,
  }));
}

/** How far the line swings, in semitones (highest minus lowest), or null when not measurable. */
export function swing(points: readonly PitchPoint[]): number | null {
  if (!isMeasurable(points)) return null;
  const values = toSemitones(points).flatMap((p) => (p.st === null ? [] : [p.st]));
  return Math.round((Math.max(...values) - Math.min(...values)) * 10) / 10;
}

export const NOT_MEASURABLE =
  'Không đo được cao độ giọng của bạn. Hãy ghi âm lại ở nơi yên tĩnh và đọc to, rõ hơn.';

/** The sentence under the chart, also what a screen reader gets instead of the picture. */
export function summarize(
  learner: readonly PitchPoint[],
  reference: readonly PitchPoint[] | null,
): string {
  const mine = swing(learner);
  if (mine === null) return NOT_MEASURABLE;
  const model = reference ? swing(reference) : null;
  if (model === null || model === 0) {
    return `Giọng bạn lên xuống khoảng ${mine} nửa cung trong câu này.`;
  }
  const detail = `${mine} nửa cung, bản mẫu ${model}`;
  if (mine / model < SWING_LOW) {
    return `Giọng bạn lên xuống ít hơn bản mẫu (${detail}). Thử nhấn rõ hơn các từ quan trọng.`;
  }
  if (mine / model > SWING_HIGH) {
    return `Giọng bạn lên xuống nhiều hơn bản mẫu (${detail}). Thử đọc đều và gọn hơn.`;
  }
  return `Độ lên xuống giọng của bạn gần với bản mẫu (${detail}).`;
}
