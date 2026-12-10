/** T053: reading and writing the device settings (no React, so `node --test` can load it). */
export const PARTNER_VOICE_KEY = 'echo.partnerVoice';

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
