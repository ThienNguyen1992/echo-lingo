'use client';

import { useEffect, useRef, useState } from 'react';

import type { AvatarRenderer } from './avatar-renderer';

import type { AvatarState } from '@/lib/avatar/avatar-state';
import { MOUTH_GAIN } from '@/lib/avatar/mouth-level';
import { cn } from '@/lib/utils';

const BLINK_DURATION_MS = 140;
const BLINK_MIN_DELAY_MS = 2400;
const BLINK_JITTER_MS = 3400;

/** Bộ điều khiển nhân vật 2D theo giao diện `AvatarRenderer`, cập nhật SVG trực tiếp không re-render React. */
export class Avatar2DRenderer implements AvatarRenderer {
  private container: HTMLElement | null = null;
  private mouth: SVGEllipseElement | null = null;
  private smile: SVGPathElement | null = null;

  mount(container: HTMLElement): void {
    this.container = container;
    this.mouth = container.querySelector('[data-testid="avatar-mouth"]');
    this.smile = container.querySelector('[data-testid="avatar-mouth-smile"]');
    this.setMouth(0);
  }

  setState(state: AvatarState): void {
    this.container?.setAttribute('data-state', state);
  }

  setHappy(happy: boolean): void {
    this.container?.setAttribute('data-happy', happy ? 'true' : 'false');
  }

  setMouth(level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    const visual = Math.min(1, clamped * MOUTH_GAIN);
    if (this.mouth) {
      this.mouth.setAttribute('data-mouth', clamped.toFixed(3));
      this.mouth.setAttribute('ry', (visual * 7.5).toFixed(2));
      this.mouth.setAttribute('rx', (6 + visual * 2).toFixed(2));
    }
    if (this.smile) {
      this.smile.style.opacity = visual > 0.08 ? '0' : '1';
    }
  }

  dispose(): void {
    this.setMouth(0);
    this.container = null;
    this.mouth = null;
    this.smile = null;
  }
}

/** Chớp mắt ngẫu nhiên ở khoảng cách không đều khi không giảm chuyển động và tab đang mở. */
function useBlink(enabled: boolean): boolean {
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setBlinking(false);
      return;
    }
    let waitTimer = 0;
    let closeTimer = 0;
    let cancelled = false;

    const schedule = () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const delay = BLINK_MIN_DELAY_MS + Math.random() * BLINK_JITTER_MS;
      waitTimer = window.setTimeout(() => {
        if (cancelled || document.visibilityState === 'hidden') return;
        setBlinking(true);
        closeTimer = window.setTimeout(() => {
          if (cancelled) return;
          setBlinking(false);
          schedule();
        }, BLINK_DURATION_MS);
      }, delay);
    };

    const onVisibility = () => {
      window.clearTimeout(waitTimer);
      window.clearTimeout(closeTimer);
      setBlinking(false);
      if (document.visibilityState !== 'hidden') schedule();
    };

    document.addEventListener('visibilitychange', onVisibility);
    schedule();
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(waitTimer);
      window.clearTimeout(closeTimer);
    };
  }, [enabled]);

  return blinking;
}

function motionClassFor(state: AvatarState, reducedMotion: boolean): string | undefined {
  if (reducedMotion) return undefined;
  if (state === 'listening') return 'avatar-nod';
  if (state === 'thinking') return 'avatar-think';
  return 'avatar-breathe';
}

interface Avatar2DProps {
  state: AvatarState;
  happy: boolean;
  reducedMotion: boolean;
  onRenderer: (renderer: AvatarRenderer | null) => void;
}

/** T027: nhân vật 2D vẽ bằng SVG inline, hỗ trợ thở, chớp mắt, gật đầu khi nghe, miệng theo âm lượng và mặt vui. */
export function Avatar2D({ state, happy, reducedMotion, onRenderer }: Avatar2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Avatar2DRenderer | null>(null);
  const blinking = useBlink(!reducedMotion);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const renderer = new Avatar2DRenderer();
    renderer.mount(container);
    rendererRef.current = renderer;
    onRenderer(renderer);
    return () => {
      onRenderer(null);
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [onRenderer]);

  useEffect(() => {
    rendererRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    rendererRef.current?.setHappy(happy);
  }, [happy]);

  return (
    <div
      ref={containerRef}
      data-testid="avatar-2d"
      data-state={state}
      data-happy={happy ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="h-full w-full select-none"
    >
      <AvatarSvg
        state={state}
        happy={happy}
        blinking={blinking}
        showThinking={state === 'thinking' && !reducedMotion}
        motionClass={motionClassFor(state, reducedMotion)}
      />
    </div>
  );
}

function AvatarSvg({
  state,
  happy,
  blinking,
  showThinking,
  motionClass,
}: {
  state: AvatarState;
  happy: boolean;
  blinking: boolean;
  showThinking: boolean;
  motionClass?: string;
}) {
  return (
    <svg viewBox="0 0 96 96" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="avatar-bg" cx="50%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#FFF8EE" />
          <stop offset="100%" stopColor="#FFE7C2" />
        </radialGradient>
      </defs>
      <rect width="96" height="96" rx="18" fill="url(#avatar-bg)" />
      <path d="M20 96c2-16 14-24 28-24s26 8 28 24Z" fill="#FF9500" />
      <path d="M40 73l8 8 8-8" fill="#FFFFFF" opacity="0.9" />
      <g data-testid="avatar-head" className={cn(motionClass)}>
        <ellipse cx="48" cy="40" rx="26" ry="26" fill="#3B2F2F" />
        <rect x="42" y="61" width="12" height="14" rx="5" fill="#FAD2B4" />
        <circle cx="24" cy="46" r="4.5" fill="#F5C39F" />
        <circle cx="72" cy="46" r="4.5" fill="#F5C39F" />
        <ellipse cx="48" cy="45" rx="22" ry="24" fill="#FAD2B4" />
        <path
          d="M25 40c2-14 13-22 23-22 12 0 22 8 23 22-6-6-13-9-23-9s-17 3-23 9Z"
          fill="#3B2F2F"
        />
        <AvatarCheeks happy={happy} />
        <AvatarBrows state={state} happy={happy} />
        <AvatarEyes blinking={blinking} happy={happy} />
        <path
          d="M48 47v4.5l2 1"
          fill="none"
          stroke="#C9926E"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <AvatarMouth happy={happy} />
      </g>
      {showThinking && <ThinkingBubble />}
    </svg>
  );
}

function AvatarCheeks({ happy }: { happy: boolean }) {
  const opacity = happy ? 0.35 : 0.12;
  return (
    <g fill="#F97316" opacity={opacity}>
      <ellipse cx="34" cy="52" rx="4.5" ry="2.5" />
      <ellipse cx="62" cy="52" rx="4.5" ry="2.5" />
    </g>
  );
}

function AvatarMouth({ happy }: { happy: boolean }) {
  return (
    <>
      <path
        data-testid="avatar-mouth-smile"
        d={happy ? 'M39 58.5q9 7 18 0' : 'M41 59.5q7 4 14 0'}
        fill="none"
        stroke="#8C3B2B"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <ellipse
        data-testid="avatar-mouth"
        data-mouth="0.000"
        cx="48"
        cy="60.5"
        rx="6"
        ry="0"
        fill="#7C2D12"
      />
    </>
  );
}

function AvatarBrows({ state, happy }: { state: AvatarState; happy: boolean }) {
  const offset = happy || state === 'listening' ? -1.5 : state === 'thinking' ? 0.8 : 0;
  return (
    <g
      transform={`translate(0 ${offset})`}
      stroke="#3B2F2F"
      strokeWidth="2"
      strokeLinecap="round"
      fill="none"
    >
      <path d="M33 36.5q4-2 8 0" />
      <path d={state === 'thinking' ? 'M55 35.5q4-2.5 8-1' : 'M55 36.5q4-2 8 0'} />
    </g>
  );
}

function AvatarEyes({ blinking, happy }: { blinking: boolean; happy: boolean }) {
  if (blinking) {
    return (
      <g stroke="#292524" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M33.5 44h7" />
        <path d="M55.5 44h7" />
      </g>
    );
  }
  if (happy) {
    return (
      <g stroke="#292524" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M33.5 45q3.5-4.5 7 0" />
        <path d="M55.5 45q3.5-4.5 7 0" />
      </g>
    );
  }
  return (
    <g>
      <circle cx="37" cy="44" r="3.2" fill="#292524" />
      <circle cx="59" cy="44" r="3.2" fill="#292524" />
      <circle cx="38" cy="42.8" r="1.1" fill="#FFFFFF" />
      <circle cx="60" cy="42.8" r="1.1" fill="#FFFFFF" />
    </g>
  );
}

function ThinkingBubble() {
  return (
    <g fill="#B45F00" opacity="0.85">
      <circle cx="77" cy="22" r="2" />
      <circle cx="83" cy="17" r="2.6" />
      <circle cx="88" cy="11" r="3" />
    </g>
  );
}
