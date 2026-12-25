/** T027: which picture is enlarged (at most one), as a pure state so the rules are tested alone. */
export interface LightboxState {
  openId: string | null;
}

export const LIGHTBOX_CLOSED: LightboxState = { openId: null };

/** Enlarging a picture closes any other one first. */
export function enlarge(_state: LightboxState, id: string): LightboxState {
  return { openId: id };
}

export function close(): LightboxState {
  return LIGHTBOX_CLOSED;
}

export function isEnlarged(state: LightboxState, id: string): boolean {
  return state.openId === id;
}

/** The enlarged picture is only one of the cards still on the page (a reload or a new turn drops it). */
export function keepIfPresent(state: LightboxState, ids: readonly string[]): LightboxState {
  return state.openId !== null && !ids.includes(state.openId) ? LIGHTBOX_CLOSED : state;
}
