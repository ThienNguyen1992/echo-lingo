/** Peaks of a recording for the little waveform; no imports so `node --test` can load it. */

/** `bars` values in 0..1: the loudest sample in each slice, scaled so the loudest bar is 1. */
export function computePeaks(samples: ArrayLike<number>, bars: number): number[] {
  if (bars <= 0 || samples.length === 0) return [];
  const peaks: number[] = [];
  for (let bar = 0; bar < bars; bar += 1) {
    const from = Math.floor((bar * samples.length) / bars);
    const to = Math.max(from + 1, Math.floor(((bar + 1) * samples.length) / bars));
    let peak = 0;
    for (let i = from; i < to && i < samples.length; i += 1) {
      peak = Math.max(peak, Math.abs(samples[i] as number));
    }
    peaks.push(peak);
  }
  const loudest = Math.max(...peaks);
  return loudest === 0 ? peaks : peaks.map((p) => p / loudest);
}
