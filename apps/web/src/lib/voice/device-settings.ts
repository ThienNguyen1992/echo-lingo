/** T053: reading and writing the device settings (no React, so `node --test` can load it). */
export const PARTNER_VOICE_KEY = 'echo.partnerVoice';
/** Subtitles of the partner's replies (FR-022): on unless the learner hid them on this device. */
export const SUBTITLES_KEY = 'echo.subtitles';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

/** The partner speaks unless the learner turned the voice off on this device. */
export function readPartnerVoice(storage: ReadableStorage | undefined): boolean {
  try {
    return storage?.getItem(PARTNER_VOICE_KEY) !== 'off';
  } catch {
    return true; // storage blocked: keep the default
  }
}

export function writePartnerVoice(storage: WritableStorage | undefined, on: boolean): void {
  try {
    storage?.setItem(PARTNER_VOICE_KEY, on ? 'on' : 'off');
  } catch {
    // storage blocked: the switch works until the page is closed
  }
}

export function readSubtitles(storage: ReadableStorage | undefined): boolean {
  try {
    return storage?.getItem(SUBTITLES_KEY) !== 'off';
  } catch {
    return true; // storage blocked: keep the default
  }
}

export function writeSubtitles(storage: WritableStorage | undefined, on: boolean): void {
  try {
    storage?.setItem(SUBTITLES_KEY, on ? 'on' : 'off');
  } catch {
    // storage blocked: the switch works until the page is closed
  }
}

/** Only the partner's text can be hidden; the learner's own messages are always shown (FR-022). */
export function showsText(author: 'learner' | 'partner', subtitles: boolean): boolean {
  return author === 'learner' || subtitles;
}
