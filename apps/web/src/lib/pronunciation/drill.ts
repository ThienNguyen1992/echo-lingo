/** Choosing the sentences that practise a few sounds. */

export const DRILL_LENGTH = 5;

/** `?sounds=θ,ð` -> the sounds asked for, each once; anything longer than a sound is dropped. */
export function drillSounds(param: string | string[] | undefined): string[] {
  if (typeof param !== 'string') return [];
  const sounds = param.split(',').map((sound) => sound.trim());
  return [...new Set(sounds.filter((sound) => sound.length > 0 && sound.length <= 4))].slice(0, 3);
}

/**
 * The sounds take turns: each gets the sentence left that says it most, so a common sound never
 * crowds out a rare one.
 */
export function pickDrill<T extends { phones?: string[] }>(
  sentences: T[],
  sounds: string[],
  limit = DRILL_LENGTH,
): T[] {
  const times = (sentence: T | undefined, sound: string) =>
    sentence?.phones?.filter((phone) => phone === sound).length ?? 0;
  const left = new Set(sentences);
  const picked: T[] = [];
  let found = true;
  while (found && picked.length < limit) {
    found = false;
    for (const sound of sounds) {
      if (picked.length >= limit) break;
      let best: T | undefined;
      for (const sentence of left) {
        if (times(sentence, sound) > times(best, sound)) best = sentence;
      }
      if (!best) continue;
      picked.push(best);
      left.delete(best);
      found = true;
    }
  }
  return picked;
}
