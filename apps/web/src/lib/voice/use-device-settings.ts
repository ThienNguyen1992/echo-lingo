'use client';

import { useCallback, useSyncExternalStore } from 'react';

import {
  readPartnerVoice,
  readSubtitles,
  writePartnerVoice,
  writeSubtitles,
} from './device-settings';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener); // another tab changed it
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/**
 * T053/T081: settings that belong to this device, not to the account (feature 004 FR-017,
 * FR-022): the "partner voice" switch and the subtitles of the partner's replies. Both are on by
 * default and kept in `localStorage` so they survive a reload.
 */
export function useDeviceSettings(): {
  partnerVoice: boolean;
  setPartnerVoice(on: boolean): void;
  subtitles: boolean;
  setSubtitles(on: boolean): void;
} {
  const partnerVoice = useSyncExternalStore(
    subscribe,
    () => readPartnerVoice(window.localStorage),
    () => true,
  );
  const subtitles = useSyncExternalStore(
    subscribe,
    () => readSubtitles(window.localStorage),
    () => true,
  );
  const setPartnerVoice = useCallback((on: boolean) => {
    writePartnerVoice(window.localStorage, on);
    for (const listener of listeners) listener();
  }, []);
  const setSubtitles = useCallback((on: boolean) => {
    writeSubtitles(window.localStorage, on);
    for (const listener of listeners) listener();
  }, []);
  return { partnerVoice, setPartnerVoice, subtitles, setSubtitles };
}
