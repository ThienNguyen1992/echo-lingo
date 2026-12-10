'use client';

import { useCallback, useSyncExternalStore } from 'react';

import { readPartnerVoice, writePartnerVoice } from './device-settings';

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
 * T053: settings that belong to this device, not to the account (feature 004 FR-017): for now
 * the "partner voice" switch. On by default; kept in `localStorage` so it survives a reload.
 */
export function useDeviceSettings(): {
  partnerVoice: boolean;
  setPartnerVoice(on: boolean): void;
} {
  const partnerVoice = useSyncExternalStore(
    subscribe,
    () => readPartnerVoice(window.localStorage),
    () => true,
  );
  const setPartnerVoice = useCallback((on: boolean) => {
    writePartnerVoice(window.localStorage, on);
    for (const listener of listeners) listener();
  }, []);
  return { partnerVoice, setPartnerVoice };
}
