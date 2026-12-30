'use client';

import type { PartnerRole } from '@echo-lingo/contracts';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { AvatarRenderer } from './avatar-renderer';

import type { AvatarMood, AvatarState } from '@/lib/avatar/avatar-state';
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

  setMood(mood: AvatarMood): void {
    this.container?.setAttribute('data-mood', mood);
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
  mood: AvatarMood;
  role?: PartnerRole | null;
  hasScene?: boolean;
  reducedMotion: boolean;
  onRenderer: (renderer: AvatarRenderer | null) => void;
}

/** T027: nhân vật 2D vẽ bằng SVG inline, hỗ trợ thở, chớp mắt, gật đầu khi nghe, miệng theo âm lượng, mặt vui, lo lắng, ngạc nhiên và tò mò. */
export function Avatar2D({
  state,
  mood,
  role,
  hasScene = false,
  reducedMotion,
  onRenderer,
}: Avatar2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Avatar2DRenderer | null>(null);
  const blinking = useBlink(!reducedMotion);
  const outfit: PartnerRole = role ?? 'partner';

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
    rendererRef.current?.setMood(mood);
  }, [mood]);

  return (
    <div
      ref={containerRef}
      data-testid="avatar-2d"
      data-state={state}
      data-mood={mood}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="relative h-full w-full select-none"
    >
      <AvatarSvg
        state={state}
        mood={mood}
        outfit={outfit}
        hasScene={hasScene}
        blinking={blinking}
        showThinking={state === 'thinking' && !reducedMotion}
        motionClass={motionClassFor(state, reducedMotion)}
      />
    </div>
  );
}

function AvatarSvg({
  state,
  mood,
  outfit,
  hasScene,
  blinking,
  showThinking,
  motionClass,
}: {
  state: AvatarState;
  mood: AvatarMood;
  outfit: PartnerRole;
  hasScene: boolean;
  blinking: boolean;
  showThinking: boolean;
  motionClass?: string;
}) {
  return (
    <svg viewBox="0 0 96 96" className="h-full w-full" aria-hidden>
      {!hasScene && (
        <>
          <defs>
            <radialGradient id="avatar-bg" cx="50%" cy="40%" r="65%">
              <stop offset="0%" stopColor="#FFF8EE" />
              <stop offset="100%" stopColor="#FFE7C2" />
            </radialGradient>
          </defs>
          <rect width="96" height="96" fill="url(#avatar-bg)" />
        </>
      )}
      <AvatarOutfit outfit={outfit} />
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
        <AvatarCheeks mood={mood} />
        <AvatarBrows state={state} mood={mood} />
        <AvatarEyes blinking={blinking} mood={mood} />
        {outfit === 'tutor' && <TutorGlasses />}
        <path
          d="M48 47v4.5l2 1"
          fill="none"
          stroke="#C9926E"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <AvatarMouth mood={mood} />
      </g>
      {showThinking && <ThinkingBubble />}
    </svg>
  );
}

const OUTFITS: Record<PartnerRole, () => ReactNode> = {
  partner: () => (
    <>
      <path d="M20 96c2-16 14-24 28-24s26 8 28 24Z" fill="#FF9500" />
      <path d="M40 73l8 8 8-8" fill="#FFFFFF" opacity="0.9" />
    </>
  ),
  tutor: () => (
    <>
      <path d="M20 96c2-16 14-24 28-24s26 8 28 24Z" fill="#2A6F68" />
      <path d="M39 73l9 9 9-9Z" fill="#FFFFFF" />
      <path
        d="M38.5 73.5L48 83l9.5-9.5"
        fill="none"
        stroke="#1E524D"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M34 86v10M48 85v11M62 86v10" stroke="#3B877E" strokeWidth="1.4" opacity="0.7" />
    </>
  ),
  interviewer: () => (
    <>
      <path d="M20 96c2-16 14-24 28-24s26 8 28 24Z" fill="#1E293B" />
      <path d="M39 72.5L48 95l9-22.5Z" fill="#F8FAFC" />
      <path d="M39 72.5L33 84l11 11ZM57 72.5L63 84 52 95Z" fill="#334155" />
      <path d="M46 74h4l-1 3.5h-2Z" fill="#D97706" />
      <path d="M47 77.5h2l1.8 13.5L48 95l-2.8-4Z" fill="#FF9500" />
      <rect x="60" y="86" width="5" height="2" rx="0.6" fill="#F8FAFC" opacity="0.85" />
    </>
  ),
};

function AvatarOutfit({ outfit }: { outfit: PartnerRole }) {
  return <g data-outfit={outfit}>{OUTFITS[outfit]()}</g>;
}

function TutorGlasses() {
  return (
    <g fill="none" stroke="#5C3D2E" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="37" cy="44" r="6.8" />
      <circle cx="59" cy="44" r="6.8" />
      <path d="M43.8 43.5q4.2-2 8.4 0M26.5 43.5l3.7.5M65.8 44l3.7-.5" />
    </g>
  );
}

function AvatarCheeks({ mood }: { mood: AvatarMood }) {
  const opacity = mood === 'happy' ? 0.35 : 0.12;
  return (
    <g fill="#F97316" opacity={opacity}>
      <ellipse cx="34" cy="52" rx="4.5" ry="2.5" />
      <ellipse cx="62" cy="52" rx="4.5" ry="2.5" />
    </g>
  );
}

const MOUTH_PATH: Readonly<Record<AvatarMood, string>> = {
  neutral: 'M41 59.5q7 4 14 0',
  happy: 'M39 58.5q9 7 18 0',
  sad: 'M42 62q6-4 12 0',
  surprised: 'M45 60.5a3 3.6 0 1 0 6 0a3 3.6 0 1 0 -6 0',
  curious: 'M42 60.5q7 2.5 13-1',
};

function AvatarMouth({ mood }: { mood: AvatarMood }) {
  return (
    <>
      <path
        data-testid="avatar-mouth-smile"
        d={MOUTH_PATH[mood]}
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

function browOffset(state: AvatarState, mood: AvatarMood): number {
  if (mood === 'surprised') return -2;
  if (mood === 'happy' || state === 'listening') return -1.5;
  return state === 'thinking' ? 0.8 : 0;
}

function AvatarBrows({ state, mood }: { state: AvatarState; mood: AvatarMood }) {
  if (mood === 'sad') {
    return (
      <g stroke="#3B2F2F" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M33 37.5q4-1 8-3.5" />
        <path d="M55 34q4 2.5 8 3.5" />
      </g>
    );
  }
  const offset = browOffset(state, mood);
  const oneRaised = state === 'thinking' || mood === 'curious';
  return (
    <g
      transform={`translate(0 ${offset})`}
      stroke="#3B2F2F"
      strokeWidth="2"
      strokeLinecap="round"
      fill="none"
    >
      <path d="M33 36.5q4-2 8 0" />
      <path d={oneRaised ? 'M55 34.5q4-3 8-1' : 'M55 36.5q4-2 8 0'} />
    </g>
  );
}

function AvatarEyes({ blinking, mood }: { blinking: boolean; mood: AvatarMood }) {
  if (blinking) {
    return (
      <g stroke="#292524" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M33.5 44h7" />
        <path d="M55.5 44h7" />
      </g>
    );
  }
  if (mood === 'happy') {
    return (
      <g stroke="#292524" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M33.5 45q3.5-4.5 7 0" />
        <path d="M55.5 45q3.5-4.5 7 0" />
      </g>
    );
  }
  const pupil = mood === 'surprised' ? 4.2 : 3.2;
  return (
    <g>
      <circle cx="37" cy="44" r={pupil} fill="#292524" />
      <circle cx="59" cy="44" r={pupil} fill="#292524" />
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
