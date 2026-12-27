import type { PronunciationSoundStat } from '@echo-lingo/contracts';

/** Fewer attempts than this say nothing about a sound yet. */
export const MIN_ATTEMPTS = 5;

export type SoundLevel = 'unknown' | 'practise' | 'fair' | 'good';

export function soundLevel(stat: PronunciationSoundStat | undefined): SoundLevel {
  if (!stat || stat.total < MIN_ATTEMPTS) return 'unknown';
  const share = stat.correct / stat.total;
  if (share < 0.6) return 'practise';
  return share < 0.85 ? 'fair' : 'good';
}

/** The sounds to practise, worst first: enough attempts and not yet good. */
export function weakestSounds(stats: PronunciationSoundStat[], count = 3): string[] {
  return stats
    .filter((stat) => ['practise', 'fair'].includes(soundLevel(stat)))
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total)
    .slice(0, count)
    .map((stat) => stat.phone);
}
