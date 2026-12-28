'use client';

import type { PartnerRole, TopicCategory } from '@echo-lingo/contracts';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { Avatar2D } from './avatar-2d';
import type { AvatarRenderer } from './avatar-renderer';
import { AvatarScene } from './scene';
import { useAvatarFrame } from './use-avatar-frame';

import {
  AVATAR_MODEL_TIMEOUT_MS,
  AVATAR_MODEL_URL,
  decideAvatar,
} from '@/lib/avatar/avatar-choice';
import type { AvatarChoice, AvatarDecision } from '@/lib/avatar/avatar-choice';
import { AVATAR_STATE_LABELS } from '@/lib/avatar/avatar-state';
import type { AvatarMood, AvatarState } from '@/lib/avatar/avatar-state';
import {
  hasWebglSupport,
  useAvatarChoice,
  usePrefersReducedMotion,
} from '@/lib/avatar/use-avatar-choice';
import { cn } from '@/lib/utils';
import type { AudioQueuePlayer } from '@/lib/voice/audio-queue-player';

const LazyAvatar3D = dynamic(() => import('./avatar-3d').then((m) => m.Avatar3D), { ssr: false });

type ProbeStatus = 'idle' | 'probing' | 'loading' | 'ready' | 'failed';

const STATE_TONE: Readonly<Record<AvatarState, string>> = {
  listening: 'border-primary/60 bg-accent text-accent-foreground',
  speaking: 'border-primary bg-primary/15 text-brand-ink',
  thinking: 'border-border bg-muted text-foreground',
  idle: 'border-border bg-card text-muted-foreground',
};

async function probeVrmModel(url: string, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    if (res.status === 405) {
      res = await fetch(url, { method: 'GET', signal: controller.signal });
    }
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

function resolveAvatarDecision(
  choice: AvatarChoice,
  webgl: boolean | null,
  status: ProbeStatus,
): AvatarDecision {
  if (choice === '2d') return { mode: '2d', notice: null };
  if (webgl === null || status === 'probing' || status === 'loading') {
    return { mode: '2d', notice: null };
  }
  return decideAvatar({ choice, webgl, modelOk: status === 'ready' });
}

function useAvatarMode(choice: AvatarChoice) {
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [status, setStatus] = useState<ProbeStatus>('idle');

  useEffect(() => {
    if (choice === '2d') {
      setStatus('idle');
      return;
    }
    const supported = hasWebglSupport();
    setWebgl(supported);
    if (!supported) {
      setStatus('failed');
      return;
    }
    let cancelled = false;
    setStatus('probing');
    void probeVrmModel(AVATAR_MODEL_URL, AVATAR_MODEL_TIMEOUT_MS).then((ok) => {
      if (!cancelled) setStatus(ok ? 'loading' : 'failed');
    });
    return () => {
      cancelled = true;
    };
  }, [choice]);

  const decision = resolveAvatarDecision(choice, webgl, status);
  const markReady = useCallback(() => setStatus('ready'), []);
  const markFailed = useCallback(() => setStatus('failed'), []);
  const mount3d = choice !== '2d' && Boolean(webgl) && (status === 'loading' || status === 'ready');

  return {
    show3d: decision.mode === '3d',
    notice: decision.notice,
    mount3d,
    markReady,
    markFailed,
  };
}

interface AvatarPanelProps {
  state: AvatarState;
  mood: AvatarMood;
  role?: PartnerRole | null;
  category?: TopicCategory | null;
  player: Pick<AudioQueuePlayer, 'analyser'>;
  children?: ReactNode;
  /** Buttons of the room, shown with the partner. */
  actions?: ReactNode;
}

/**
 * T027/T030: khung hiển thị nhân vật AI cùng nhãn trạng thái ("Đang nghe / Đang nghĩ / Đang nói").
 * Luôn dựng bản 2D trước, chỉ hoán đổi sang 3D khi WebGL và `/avatar/partner.vrm` sẵn sàng.
 */
export function AvatarPanel({
  state,
  mood,
  role,
  category,
  player,
  children,
  actions,
}: AvatarPanelProps) {
  const { choice } = useAvatarChoice();
  const reducedMotion = usePrefersReducedMotion();
  const { show3d, notice, mount3d, markReady, markFailed } = useAvatarMode(choice);

  const [renderer2d, setRenderer2d] = useState<AvatarRenderer | null>(null);
  const [renderer3d, setRenderer3d] = useState<AvatarRenderer | null>(null);

  useAvatarFrame({
    renderer: show3d ? renderer3d : renderer2d,
    player,
    speaking: state === 'speaking',
  });

  return (
    <div
      // Phones put the actions under the picture; wider screens put them beside it, so the chat is taller.
      className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2"
      data-testid="avatar-panel"
      data-avatar-mode={show3d ? '3d' : '2d'}
      data-avatar-state={state}
    >
      <AvatarViewport
        state={state}
        mood={mood}
        role={role}
        category={category}
        reducedMotion={reducedMotion}
        show3d={show3d}
        mount3d={mount3d}
        onReady={markReady}
        onError={markFailed}
        onRenderer2d={setRenderer2d}
        onRenderer3d={setRenderer3d}
      />
      <div className="flex min-w-0 flex-col gap-1">
        {children}
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="avatar-state-label"
            aria-live="polite"
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium',
              STATE_TONE[state],
            )}
          >
            {AVATAR_STATE_LABELS[state]}
          </span>
        </div>
        {notice && (
          <p
            data-testid="avatar-fallback-notice"
            role="note"
            className="text-xs text-muted-foreground max-sm:sr-only"
          >
            {notice}
          </p>
        )}
      </div>
      {actions && <div className="col-span-2 sm:col-span-1 sm:col-start-2">{actions}</div>}
    </div>
  );
}

function AvatarViewport({
  state,
  mood,
  role,
  category,
  reducedMotion,
  show3d,
  mount3d,
  onReady,
  onError,
  onRenderer2d,
  onRenderer3d,
}: {
  state: AvatarState;
  mood: AvatarMood;
  role?: PartnerRole | null;
  category?: TopicCategory | null;
  reducedMotion: boolean;
  show3d: boolean;
  mount3d: boolean;
  onReady: () => void;
  onError: () => void;
  onRenderer2d: (r: AvatarRenderer | null) => void;
  onRenderer3d: (r: AvatarRenderer | null) => void;
}) {
  return (
    <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl border bg-brand-soft sm:row-span-2 sm:size-28">
      {category && <AvatarScene category={category} />}
      {!show3d && (
        <Avatar2D
          state={state}
          mood={mood}
          role={role}
          hasScene={Boolean(category)}
          reducedMotion={reducedMotion}
          onRenderer={onRenderer2d}
        />
      )}
      {mount3d && (
        <div
          className={cn(
            'absolute inset-0',
            show3d ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        >
          <LazyAvatar3D
            state={state}
            mood={mood}
            reducedMotion={reducedMotion}
            onReady={onReady}
            onError={onError}
            onRenderer={onRenderer3d}
          />
        </div>
      )}
    </div>
  );
}
