/**
 * T030 (feature 006): small pure helpers for a video card. No imports, so `node --test` loads it
 * directly. Addresses are built here from a checked id and nowhere else: the page never uses a
 * link text that came from the server (FR-008).
 */

/** The ids YouTube uses; the contract checks the same (`YOUTUBE_VIDEO_ID`). */
const VIDEO_ID = /^[A-Za-z0-9_-]{1,32}$/;

export function isVideoId(value: unknown): value is string {
  return typeof value === 'string' && VIDEO_ID.test(value);
}

/** "7 phút 12 giây", "45 giây", "1 giờ 2 phút": the length of a video in words. */
export function lengthLabel(durationSec: number): string {
  const total = Math.max(0, Math.round(durationSec));
  if (total < 60) return `${total} giây`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return minutes > 0 ? `${hours} giờ ${minutes} phút` : `${hours} giờ`;
  return seconds > 0 ? `${minutes} phút ${seconds} giây` : `${minutes} phút`;
}

/** The player address (no cookies, no related videos from other channels), or null for a bad id. */
export function embedUrl(videoId: string): string | null {
  if (!isVideoId(videoId)) return null;
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&playsinline=1`;
}

/** The address of the video on YouTube ("Mở trên YouTube"), or null for a bad id. */
export function watchUrl(videoId: string): string | null {
  if (!isVideoId(videoId)) return null;
  return `https://www.youtube.com/watch?v=${videoId}`;
}
