'use client';

import type { SessionLengthMin } from '@echo-lingo/contracts';
import { useCallback, useSyncExternalStore } from 'react';

import { readSessionLength, writeSessionLength } from './session-length';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener); // another tab changed it
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Feature 009: the length chosen for the next session, kept on this device. */
export function useSessionLength(): [SessionLengthMin, (length: SessionLengthMin) => void] {
  const length = useSyncExternalStore(
    subscribe,
    () => readSessionLength(window.localStorage),
    () => readSessionLength(undefined),
  );
  const setLength = useCallback((next: SessionLengthMin) => {
    writeSessionLength(window.localStorage, next);
    for (const listener of listeners) listener();
  }, []);
  return [length, setLength];
}
