'use client';

import { useEffect, useRef } from 'react';

import type { Avatar3DAdapter } from './avatar-3d-adapter';
import type { AvatarRenderer } from './avatar-renderer';

import type { AvatarMood, AvatarState } from '@/lib/avatar/avatar-state';

interface Avatar3DProps {
  state: AvatarState;
  mood: AvatarMood;
  reducedMotion: boolean;
  onReady: () => void;
  onError: () => void;
  onRenderer: (renderer: AvatarRenderer | null) => void;
}

/**
 * T028: thành phần nhân vật 3D chỉ tải khi cần thông qua dynamic `import()` tới `avatar-3d-adapter`.
 * Nếu thiếu file `/avatar/partner.vrm` hoặc thiết bị lỗi WebGL, gọi `onError` để lùi về 2D êm ái.
 */
export function Avatar3D({
  state,
  mood,
  reducedMotion,
  onReady,
  onError,
  onRenderer,
}: Avatar3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<Avatar3DAdapter | null>(null);
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;
  const callbacksRef = useRef({ onReady, onError, onRenderer });
  callbacksRef.current = { onReady, onError, onRenderer };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;

    void import('./avatar-3d-adapter')
      .then(({ Avatar3DAdapter: Adapter }) => {
        if (cancelled) return;
        const adapter = new Adapter({
          reducedMotion: reducedRef.current,
          onReady: () => {
            if (!cancelled) callbacksRef.current.onReady();
          },
          onError: () => {
            if (!cancelled) callbacksRef.current.onError();
          },
        });
        adapterRef.current = adapter;
        adapter.mount(container);
        callbacksRef.current.onRenderer(adapter);
      })
      .catch(() => {
        if (!cancelled) callbacksRef.current.onError();
      });

    return () => {
      cancelled = true;
      callbacksRef.current.onRenderer(null);
      adapterRef.current?.dispose();
      adapterRef.current = null;
    };
  }, []);

  useEffect(() => {
    adapterRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    adapterRef.current?.setMood(mood);
  }, [mood]);

  useEffect(() => {
    adapterRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  return <div ref={containerRef} data-testid="avatar-3d" className="h-full w-full" />;
}
