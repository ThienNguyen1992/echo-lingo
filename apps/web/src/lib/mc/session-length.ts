import { DEFAULT_SESSION_LENGTH_MIN, SESSION_LENGTHS_MIN } from '@echo-lingo/contracts';
import type { SessionLengthMin } from '@echo-lingo/contracts';

/** Feature 009: the length chosen for the next session, kept on this device (data-model.md "Device settings"). */
export const SESSION_LENGTH_KEY = 'echo.sessionLength';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

export function isSessionLength(value: unknown): value is SessionLengthMin {
  return SESSION_LENGTHS_MIN.some((allowed) => allowed === value);
}

/** The stored length, or the default when nothing valid is stored or storage is blocked. */
export function readSessionLength(storage: ReadableStorage | undefined): SessionLengthMin {
  try {
    const stored = storage?.getItem(SESSION_LENGTH_KEY) ?? '';
    const value = /^\d{1,2}$/.test(stored) ? Number(stored) : NaN;
    return isSessionLength(value) ? value : DEFAULT_SESSION_LENGTH_MIN;
  } catch {
    return DEFAULT_SESSION_LENGTH_MIN;
  }
}

/** The length to send with `POST /api/sessions`: the device setting, or 10 minutes. */
export function currentSessionLength(): SessionLengthMin {
  return readSessionLength(typeof window === 'undefined' ? undefined : window.localStorage);
}

export function writeSessionLength(
  storage: WritableStorage | undefined,
  length: SessionLengthMin,
): void {
  try {
    storage?.setItem(SESSION_LENGTH_KEY, String(length));
  } catch {
    // storage blocked: the choice lasts until the page is closed
  }
}
