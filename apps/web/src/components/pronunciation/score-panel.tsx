import { AlertTriangle, MicOff } from 'lucide-react';

import type { AssessmentResult } from '@/lib/pronunciation/api';
import {
  RATING_INFO,
  SCORE_PARTS,
  scoreLabel,
  unusableAdvice,
  WARNING_NOTE,
} from '@/lib/pronunciation/labels';
import type { Rating, ScoreTone } from '@/lib/pronunciation/labels';
import { cn } from '@/lib/utils';

const TONE_STROKE: Record<ScoreTone, string> = {
  good: 'stroke-emerald-600',
  fair: 'stroke-amber-500',
  low: 'stroke-red-600',
};
const TONE_BAR: Record<ScoreTone, string> = {
  good: 'bg-emerald-600',
  fair: 'bg-amber-500',
  low: 'bg-red-600',
};
const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** The overall score as a ring with the number and its plain label in the middle. */
function Gauge({ score }: { score: number }) {
  const { label, tone } = scoreLabel(score);
  return (
    <div
      role="img"
      aria-label={`Điểm tổng ${score} trên 100, ${label}`}
      className="relative size-36 shrink-0"
    >
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={RADIUS} className="fill-none stroke-muted" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={RADIUS}
          className={cn('draw-ring fill-none', TONE_STROKE[tone])}
          style={{ '--ring-length': CIRCUMFERENCE } as React.CSSProperties}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - score / 100)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
        <span className="pop-in text-4xl font-bold tabular-nums">{score}</span>
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
      </div>
    </div>
  );
}

function Part({ label, hint, score }: { label: string; hint: string; score: number }) {
  const { label: word, tone } = scoreLabel(score);
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium" title={hint}>
          {label}
        </span>
        <span className="tabular-nums text-muted-foreground">
          {score} · {word}
        </span>
      </div>
      <div
        role="meter"
        aria-label={`${label}: ${score} trên 100`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn('grow-x h-full rounded-full', TONE_BAR[tone])}
          style={{ width: `${score}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </li>
  );
}

const LEGEND: Rating[] = ['good', 'understandable', 'wrong', 'missing'];

/**
 * T033 (FR-004, FR-005, FR-015): the overall score and its three parts, or — when the recording
 * cannot be scored — advice to record again and no number at all.
 */
export function ScorePanel({ result }: { result: AssessmentResult }) {
  if (result.quality === 'unusable') {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-xl border border-dashed bg-card p-4 text-sm"
      >
        <MicOff className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="flex flex-col gap-1">
          <p className="font-semibold">Chưa chấm được bản ghi này</p>
          <p>{unusableAdvice(result.reasons)}</p>
        </div>
      </div>
    );
  }
  const parts = SCORE_PARTS.map((part) => ({ ...part, score: result[part.key] ?? 0 }));
  return (
    <section aria-label="Kết quả chấm điểm" className="flex flex-col gap-4">
      {result.quality === 'warning' && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-500 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {WARNING_NOTE}
        </p>
      )}
      <div className="flex flex-col items-center gap-5 rounded-xl border bg-card p-5 sm:flex-row">
        <Gauge score={result.overall ?? 0} />
        <ul className="flex w-full flex-col gap-3">
          {parts.map((part) => (
            <Part key={part.key} label={part.label} hint={part.hint} score={part.score} />
          ))}
        </ul>
      </div>
      <ul aria-label="Chú giải màu" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {LEGEND.map((rating) => (
          <li key={rating} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn('inline-block h-3.5 w-5 rounded border', RATING_INFO[rating].chip)}
            />
            {RATING_INFO[rating].label}
          </li>
        ))}
      </ul>
    </section>
  );
}
