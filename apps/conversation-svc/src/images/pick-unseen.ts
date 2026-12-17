import type { ImageCandidate } from '@echo-lingo/contracts';

import type { SeenImage } from '../persistence/message-image.repository';

/**
 * Research R4: the first `count` photos of a candidate list that the session has not shown yet, in the
 * service's order. A photo is the same photo by `(provider, imageId)`; one picked twice from the list
 * (a repeated candidate) is returned once. Pure: nothing is read or stored here.
 */
export function pickUnseen(
  candidates: readonly ImageCandidate[],
  seen: readonly SeenImage[],
  count: number,
): ImageCandidate[] {
  const taken = new Set(seen.map((s) => `${s.provider}:${s.providerImageId}`));
  const picked: ImageCandidate[] = [];
  for (const candidate of candidates) {
    if (picked.length >= count) break;
    const key = `${candidate.provider}:${candidate.imageId}`;
    if (taken.has(key)) continue;
    taken.add(key);
    picked.push(candidate);
  }
  return picked;
}
