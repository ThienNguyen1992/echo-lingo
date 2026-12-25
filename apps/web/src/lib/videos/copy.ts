/**
 * T049 (feature 006): the Vietnamese words of the video cards in one place, so the wording is
 * checked by a test and never carries technical terms. No imports, so `node --test` loads it.
 */
export const VIDEO_COPY = {
  /** The label of the list of cards under a partner message. */
  listLabel: 'Video gợi ý',
  play: 'Phát',
  watchedDone: 'Đã xem xong',
  openOnYoutube: 'Mở trên YouTube',
  /** The player could not load or the video cannot be played here: the link stays. */
  unplayable: 'Không phát được video ở đây. Bạn có thể mở trên YouTube.',
} as const;

/** The title of the player's frame, for screen readers. */
export function playerTitle(title: string): string {
  return `Video: ${title}`;
}
