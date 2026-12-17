import { IMAGE_LIMITS, ImageCandidate } from '@echo-lingo/contracts';

/** Text of a service for the page: no control characters, one space between words, cut to `max`. */
export function cleanText(value: unknown, max: number): string {
  const printable = [...String(value ?? '')]
    .map((char) => (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? ' ' : char))
    .join('');
  return printable.replaceAll(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * What FR-008 asks of a photo, in one place for both services (research R4): `ImageCandidate`
 * holds the rules (landscape with width at least 1.2 times the height, at least 1000 wide, https
 * on the service's own host, a photographer and links, a clean alt text). A photo that fails
 * any rule is dropped, never repaired; a photo seen twice counts once; at most 10 are kept.
 */
export function filterCandidates(raw: readonly unknown[]): ImageCandidate[] {
  const seen = new Set<string>();
  const kept: ImageCandidate[] = [];
  for (const item of raw) {
    const parsed = ImageCandidate.safeParse(item);
    if (!parsed.success) continue;
    const key = `${parsed.data.provider}:${parsed.data.imageId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(parsed.data);
    if (kept.length === IMAGE_LIMITS.MAX_CANDIDATES) break;
  }
  return kept;
}
