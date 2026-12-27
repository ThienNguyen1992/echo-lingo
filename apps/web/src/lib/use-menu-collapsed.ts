'use client';

import { useCallback, useSyncExternalStore } from 'react';

const KEY = 'echo.menuCollapsed';
const listeners = new Set<() => void>();
/** Used when the browser refuses storage: the choice then lasts until a reload. */
let inMemory = false;

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return inMemory;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener); // another tab changed it
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Whether the learner shrank the desktop sidebar, kept on this device. */
export function useMenuCollapsed(): [boolean, () => void] {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  const toggle = useCallback(() => {
    inMemory = !read();
    try {
      window.localStorage.setItem(KEY, inMemory ? '1' : '0');
    } catch {
      // Storage refused: `inMemory` carries the choice.
    }
    for (const listener of listeners) listener();
  }, []);
  return [collapsed, toggle];
}
