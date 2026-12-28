'use client';

import { CircleCheck, Lightbulb } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { WordSpeaker } from '@/components/topics/word-speaker';
import { buildPronunciationPracticeUrl } from '@/lib/report/pronunciation-link';
import {
  REVIEW_CARD_GROUP_LABELS,
  REVIEW_CARD_KIND_LABELS,
  REVIEW_COPY,
  REVIEW_RATING_OPTIONS,
  REVIEW_STATE_LABELS,
} from '@/lib/review/copy';
import { checkRecallAnswer, describeCard } from '@/lib/review/recall';
import type { RecallCheckResult, RecallPromptSpec, RecallRating } from '@/lib/review/recall';
import type { ReviewCardView } from '@/lib/review/review-api';

export interface ConflictState {
  state: number;
  reps: number;
  due: string;
}

interface ReviewCardProps {
  card: ReviewCardView;
  busy: boolean;
  rateError: string | null;
  conflict: ConflictState | null;
  onRate: (rating: RecallRating, matched: boolean | undefined) => void;
  onRemove: () => void;
  onSkipConflict: () => void;
}

function RemoveControl({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button
        type="button"
        data-testid="remove-card-btn"
        disabled={busy}
        onClick={() => setConfirming(true)}
        className="text-xs text-muted-foreground hover:text-destructive"
      >
        {REVIEW_COPY.removeButton}
      </button>
    );
  }
  return (
    <div data-testid="remove-confirm" className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">{REVIEW_COPY.removeConfirmTitle}</span>
      <button
        type="button"
        data-testid="confirm-remove-btn"
        disabled={busy}
        onClick={onConfirm}
        className="rounded-md bg-destructive px-2.5 py-1 font-medium text-destructive-foreground"
      >
        {REVIEW_COPY.removeConfirmButton}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="rounded-md border px-2.5 py-1 hover:bg-accent"
      >
        {REVIEW_COPY.removeCancelButton}
      </button>
    </div>
  );
}

function RatingButtons({
  suggested,
  busy,
  onSelect,
}: {
  suggested: RecallRating | null;
  busy: boolean;
  onSelect: (rating: RecallRating) => void;
}) {
  return (
    <div className="flex flex-col gap-2 pt-2">
      <p className="text-xs font-medium text-muted-foreground">{REVIEW_COPY.ratingPrompt}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {REVIEW_RATING_OPTIONS.map((opt) => {
          const isSuggested = suggested === opt.rating;
          return (
            <button
              key={opt.rating}
              type="button"
              data-testid={`rate-btn-${opt.rating}`}
              disabled={busy}
              onClick={() => onSelect(opt.rating)}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition hover:border-primary disabled:opacity-50 ${
                isSuggested ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'bg-card'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="text-sm font-semibold">
                  {opt.keyHint}. {opt.label}
                </span>
                {isSuggested ? (
                  <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    {REVIEW_COPY.suggestedBadge}
                  </span>
                ) : null}
              </div>
              <span className="mt-0.5 text-xs text-muted-foreground">{opt.hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ConflictNotice({ conflict, onSkip }: { conflict: ConflictState; onSkip: () => void }) {
  const stateLabel =
    REVIEW_STATE_LABELS[conflict.state as keyof typeof REVIEW_STATE_LABELS] ??
    String(conflict.state);
  const dueText = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(conflict.due));
  return (
    <div
      data-testid="card-conflict"
      role="alert"
      className="flex flex-col gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
    >
      <p className="font-medium">{REVIEW_COPY.conflictTitle}</p>
      <p className="text-xs text-muted-foreground">
        Trạng thái hiện tại: {stateLabel} · Lượt: {conflict.reps} · Hẹn lại: {dueText}
      </p>
      <div>
        <button
          type="button"
          data-testid="skip-conflict-btn"
          onClick={onSkip}
          className="rounded-lg border bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent"
        >
          {REVIEW_COPY.conflictAction}
        </button>
      </div>
    </div>
  );
}

function TypingReveal({
  result,
  expectedText,
  speechText,
  example,
}: {
  result: RecallCheckResult;
  expectedText: string;
  speechText: string;
  example?: string;
}) {
  const tone = result.matched
    ? 'text-emerald-700 dark:text-emerald-400'
    : 'text-amber-700 dark:text-amber-400';
  const Icon = result.matched ? CircleCheck : Lightbulb;
  return (
    <div
      data-testid="card-reveal"
      className={`rise-in flex flex-col gap-2 rounded-xl border p-4 ${
        result.matched
          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950'
          : 'border-amber-600 bg-amber-50 dark:bg-amber-950'
      }`}
    >
      <p
        data-testid="recall-feedback"
        className={`flex items-center gap-2 text-base font-semibold ${tone}`}
      >
        <Icon className="pop-in size-6" aria-hidden />
        {result.matched ? REVIEW_COPY.matchFeedback : REVIEW_COPY.mismatchFeedback}
      </p>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">{REVIEW_COPY.answerLabel}</span>
        <span data-testid="card-answer" lang="en" className="font-semibold">
          {expectedText}
        </span>
        <WordSpeaker word={speechText} label={REVIEW_COPY.listenLabel} />
      </div>
      {example ? (
        <p className="text-xs text-muted-foreground">
          {REVIEW_COPY.exampleLabel} <span lang="en">{example}</span>
        </p>
      ) : null}
    </div>
  );
}

function PronunciationFront({ speechText, example }: { speechText: string; example?: string }) {
  const link = buildPronunciationPracticeUrl(speechText);
  return (
    <div
      data-testid="pronunciation-card"
      className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4"
    >
      <p className="text-xs text-muted-foreground">{REVIEW_COPY.pronunciationPrompt}</p>
      <div className="flex items-center gap-2">
        <p data-testid="card-front" lang="en" className="text-lg font-semibold">
          {speechText}
        </p>
        <WordSpeaker word={speechText} label={REVIEW_COPY.listenLabel} />
      </div>
      {example ? (
        <p className="text-xs text-muted-foreground">
          {REVIEW_COPY.exampleLabel} <span lang="en">{example}</span>
        </p>
      ) : null}
      {link ? (
        <div>
          <Link
            href={link}
            data-testid="pronunciation-practice-link"
            className="text-sm font-medium text-primary underline underline-offset-4"
          >
            {REVIEW_COPY.practisePronunciation}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function TypingSection({
  card,
  spec,
  typed,
  check,
  onTypedChange,
  onCheck,
}: {
  card: ReviewCardView;
  spec: RecallPromptSpec;
  typed: string;
  check: RecallCheckResult | null;
  onTypedChange: (value: string) => void;
  onCheck: (event: FormEvent) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">
          {card.kind === 'mistake' ? REVIEW_COPY.mistakePrompt : REVIEW_COPY.wordPrompt}
        </p>
        <p
          data-testid="card-front"
          lang={card.kind === 'mistake' ? 'en' : 'vi'}
          className="break-words text-lg font-semibold"
        >
          {spec.frontText}
        </p>
      </div>
      {check ? (
        <TypingReveal
          result={check}
          expectedText={spec.expectedText}
          speechText={spec.speechText}
          example={card.example}
        />
      ) : (
        <form onSubmit={onCheck} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            data-testid="recall-input"
            value={typed}
            onChange={(e) => onTypedChange(e.target.value)}
            placeholder={REVIEW_COPY.inputPlaceholder}
            autoFocus
            className="flex-1 rounded-xl border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            data-testid="check-answer-btn"
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            {REVIEW_COPY.checkButton}
          </button>
        </form>
      )}
    </>
  );
}

function useRatingShortcuts(enabled: boolean, busy: boolean, onSelect: (r: RecallRating) => void) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (busy || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const rating = Number(event.key) as RecallRating;
      if (rating >= 1 && rating <= 4) {
        event.preventDefault();
        onSelect(rating);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, busy, onSelect]);
}

function CardHeader({
  card,
  busy,
  onRemove,
}: {
  card: ReviewCardView;
  busy: boolean;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-xs">
        <span className="rounded-md bg-accent px-2 py-0.5 font-medium">
          {REVIEW_CARD_KIND_LABELS[card.kind]}
        </span>
        <span className="rounded-md border px-2 py-0.5 text-muted-foreground">
          {REVIEW_CARD_GROUP_LABELS[card.group]}
        </span>
      </div>
      <RemoveControl key={card.id} busy={busy} onConfirm={onRemove} />
    </div>
  );
}

function CardFooter({
  rateError,
  conflict,
  canRate,
  suggested,
  busy,
  onSkipConflict,
  onSelectRating,
}: {
  rateError: string | null;
  conflict: ConflictState | null;
  canRate: boolean;
  suggested: RecallRating | null;
  busy: boolean;
  onSkipConflict: () => void;
  onSelectRating: (rating: RecallRating) => void;
}) {
  return (
    <>
      {rateError ? (
        <p data-testid="rate-error" role="alert" className="text-sm text-destructive">
          {rateError}
        </p>
      ) : null}
      {conflict ? <ConflictNotice conflict={conflict} onSkip={onSkipConflict} /> : null}
      {canRate ? (
        <RatingButtons suggested={suggested} busy={busy} onSelect={onSelectRating} />
      ) : null}
    </>
  );
}

/**
 * Single flashcard UI: typed recall or pronunciation practice, listen, rate 1–4, remove (T017–T019).
 * The caller gives it the card's id as `key`, so each card starts empty and slides in.
 */
export function ReviewCard({
  card,
  busy,
  rateError,
  conflict,
  onRate,
  onRemove,
  onSkipConflict,
}: ReviewCardProps) {
  const spec = describeCard(card);
  const [typed, setTyped] = useState('');
  const [check, setCheck] = useState<RecallCheckResult | null>(null);
  const canRate = (!spec.needsTyping || check !== null) && !conflict;
  const matchedFlag = spec.needsTyping ? check?.matched : undefined;

  useRatingShortcuts(canRate, busy, (rating) => onRate(rating, matchedFlag));

  function handleCheck(event: FormEvent) {
    event.preventDefault();
    setCheck(checkRecallAnswer(card, typed));
    (document.activeElement as HTMLElement | null)?.blur();
  }

  return (
    <article
      data-testid="review-card"
      className="rise-in flex flex-col gap-4 rounded-2xl border bg-card p-6 shadow-sm"
    >
      <CardHeader card={card} busy={busy} onRemove={onRemove} />
      {spec.needsTyping ? (
        <TypingSection
          card={card}
          spec={spec}
          typed={typed}
          check={check}
          onTypedChange={setTyped}
          onCheck={handleCheck}
        />
      ) : (
        <PronunciationFront speechText={spec.speechText} example={card.example} />
      )}
      <CardFooter
        rateError={rateError}
        conflict={conflict}
        canRate={canRate}
        suggested={check?.suggestedRating ?? null}
        busy={busy}
        onSkipConflict={onSkipConflict}
        onSelectRating={(rating) => onRate(rating, matchedFlag)}
      />
    </article>
  );
}
