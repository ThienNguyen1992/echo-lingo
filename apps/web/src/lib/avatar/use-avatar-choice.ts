'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { DEFAULT_AVATAR_CHOICE, readAvatarChoice, writeAvatarChoice } from './avatar-choice';
import type { AvatarChoice } from './avatar-choice';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Đọc và lưu lựa chọn hiển thị nhân vật (`echo.avatar`) trên thiết bị này. */
export function useAvatarChoice(): {
  choice: AvatarChoice;
  setChoice(choice: AvatarChoice): void;
} {
  const choice = useSyncExternalStore(
    subscribe,
    () => readAvatarChoice(window.localStorage),
    () => DEFAULT_AVATAR_CHOICE,
  );
  const setChoice = useCallback((next: AvatarChoice) => {
    writeAvatarChoice(window.localStorage, next);
    for (const listener of listeners) listener();
  }, []);
  return { choice, setChoice };
}

/** Kiểm tra trình duyệt có tạo được ngữ cảnh WebGL hay không. */
export function hasWebglSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Theo dõi cài đặt hệ thống `prefers-reduced-motion` (FR-018). */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}
