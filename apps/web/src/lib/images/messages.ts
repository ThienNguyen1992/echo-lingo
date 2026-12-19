/**
 * T068 (feature 007, US5, FR-009): Vietnamese status notes for picture cards, kept with no imports
 * so `node --test` loads it directly and carries no technical terms.
 */
export const IMAGE_MESSAGES = {
  /** Shown in place of a stock photo when the browser could not load it (`onError`). */
  brokenPhoto: 'Ảnh này không còn hiển thị được',
} as const;
