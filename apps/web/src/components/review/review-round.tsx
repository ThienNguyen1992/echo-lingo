'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Celebration } from '@/components/celebration';
import { ReviewCard } from '@/components/review/review-card';
import type { ConflictState } from '@/components/review/review-card';
import { ApiError } from '@/lib/api-client';
import { REVIEW_COPY } from '@/lib/review/copy';
import type { RecallRating } from '@/lib/review/recall';
import { getReviewQueue, rateCard, removeCard, reviewSummaryKey } from '@/lib/review/review-api';
import type { ReviewCardView } from '@/lib/review/review-api';

function readConflict(error: ApiError): ConflictState | null {
  const details = error.body?.details as { card?: ConflictState } | undefined;
  return details?.card ?? null;
}

function RoundDone({
  reviewedCount,
  onMore,
  onBack,
}: {
  reviewedCount: number;
  onMore: () => void;
  onBack: () => void;
}) {
  return (
    <section
      data-testid="review-round-done"
      className="rise-in mx-auto mt-8 flex max-w-2xl flex-col items-center gap-4 overflow-hidden rounded-2xl border bg-card p-6 py-10 text-center shadow-sm"
    >
      {reviewedCount > 0 && <Celebration />}
      <h1 className="text-2xl font-bold">{REVIEW_COPY.roundDoneTitle}</h1>
      <p className="text-sm text-muted-foreground">
        {REVIEW_COPY.roundDoneSubtitle} ({reviewedCount} thẻ)
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          data-testid="review-more-btn"
          onClick={onMore}
          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          {REVIEW_COPY.reviewMoreButton}
        </button>
        <button
          type="button"
          data-testid="back-to-home-btn"
          onClick={onBack}
          className="rounded-xl border px-4 py-2 text-sm font-medium hover:bg-accent"
        >
          {REVIEW_COPY.backToHomeButton}
        </button>
      </div>
    </section>
  );
}

function useQueueLoader() {
  const [cards, setCards] = useState<ReviewCardView[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [roundDone, setRoundDone] = useState(false);
  const againIds = useRef(new Set<string>());

  const loadQueue = useCallback(async (onlyAgain: boolean) => {
    setLoading(true);
    setLoadError(false);
    try {
      const queue = await getReviewQueue();
      const next = onlyAgain ? queue.cards.filter((c) => againIds.current.has(c.id)) : queue.cards;
      setCards(next);
      setIndex(0);
      setRoundDone(next.length === 0);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue(false);
  }, [loadQueue]);

  return {
    cards,
    index,
    setIndex,
    loading,
    loadError,
    roundDone,
    setRoundDone,
    againIds,
    loadQueue,
  };
}

function useReviewRoundState() {
  const queryClient = useQueryClient();
  const queue = useQueueLoader();
  const [busy, setBusy] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [reviewedCount, setReviewedCount] = useState(0);

  const advance = async () => {
    setRateError(null);
    setConflict(null);
    const nextIndex = queue.index + 1;
    if (nextIndex < queue.cards.length) {
      queue.setIndex(nextIndex);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: reviewSummaryKey });
    if (queue.againIds.current.size > 0) await queue.loadQueue(true);
    else queue.setRoundDone(true);
  };

  return {
    ...queue,
    busy,
    rateError,
    conflict,
    reviewedCount,
    queryClient,
    setBusy,
    setRateError,
    setConflict,
    setReviewedCount,
    advance,
  };
}

function useRoundActions(state: ReturnType<typeof useReviewRoundState>) {
  async function handleRate(rating: RecallRating, matched: boolean | undefined) {
    const card = state.cards[state.index];
    if (!card || state.busy) return;
    state.setBusy(true);
    state.setRateError(null);
    try {
      await rateCard(card.id, {
        rating,
        expectedReps: card.reps,
        ...(matched === undefined ? {} : { matched }),
      });
      if (rating === 1) state.againIds.current.add(card.id);
      else state.againIds.current.delete(card.id);
      state.setReviewedCount((n) => n + 1);
      await state.advance();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        state.setConflict(
          readConflict(error) ?? { state: card.state, reps: card.reps, due: card.due },
        );
      } else {
        state.setRateError(REVIEW_COPY.rateError);
      }
    } finally {
      state.setBusy(false);
    }
  }

  async function handleRemove() {
    const card = state.cards[state.index];
    if (!card || state.busy) return;
    state.setBusy(true);
    try {
      await removeCard(card.id);
      state.againIds.current.delete(card.id);
      void state.queryClient.invalidateQueries({ queryKey: reviewSummaryKey });
      await state.advance();
    } catch {
      state.setRateError(REVIEW_COPY.rateError);
    } finally {
      state.setBusy(false);
    }
  }

  return { handleRate, handleRemove };
}

function RoundError({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-3 rounded-2xl border bg-card p-6 py-8">
      <p className="text-sm text-destructive">{REVIEW_COPY.summaryLoadError}</p>
      <button
        type="button"
        onClick={onRetry}
        className="self-start rounded-lg border px-4 py-2 text-sm font-medium"
      >
        {REVIEW_COPY.retryLoadButton}
      </button>
    </section>
  );
}

/** Coordinates one review round: queue, learning ("Again") re-fetch, 409/errors, and summary (T017). */
export function ReviewRound({ onExit }: { onExit: () => void }) {
  const state = useReviewRoundState();
  const { handleRate, handleRemove } = useRoundActions(state);
  const current = state.cards[state.index];

  if (state.loading) {
    return (
      <section className="mx-auto max-w-2xl py-8">
        <div role="status" className="h-64 animate-pulse rounded-2xl border bg-card" />
      </section>
    );
  }
  if (state.loadError) return <RoundError onRetry={() => void state.loadQueue(false)} />;
  if (state.roundDone) {
    return (
      <RoundDone
        reviewedCount={state.reviewedCount}
        onMore={() => {
          state.againIds.current.clear();
          void state.loadQueue(false);
        }}
        onBack={onExit}
      />
    );
  }
  if (!current) return null;

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-4 py-8">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span data-testid="round-progress">
          {REVIEW_COPY.roundProgress}: {state.index + 1} / {state.cards.length}
        </span>
        <button type="button" onClick={onExit} className="hover:text-foreground">
          {REVIEW_COPY.backToHomeButton}
        </button>
      </div>
      <progress
        aria-label={REVIEW_COPY.roundProgress}
        value={state.index}
        max={state.cards.length}
        className="h-2 w-full overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary [&::-webkit-progress-value]:transition-[inline-size] [&::-webkit-progress-value]:duration-500"
      />
      <ReviewCard
        key={current.id}
        card={current}
        busy={state.busy}
        rateError={state.rateError}
        conflict={state.conflict}
        onRate={(rating, matched) => void handleRate(rating, matched)}
        onRemove={() => void handleRemove()}
        onSkipConflict={() => {
          state.againIds.current.delete(current.id);
          void state.advance();
        }}
      />
    </section>
  );
}
