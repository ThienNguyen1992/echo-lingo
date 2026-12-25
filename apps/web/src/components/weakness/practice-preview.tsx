'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';

import { WeaknessEmpty } from './weakness-empty';

import { ApiError } from '@/lib/api-client';
import { buildPronunciationPracticeUrl } from '@/lib/report/pronunciation-link';
import { WEAKNESS_COPY } from '@/lib/weakness/copy';
import { practiceErrorText } from '@/lib/weakness/practice-error';
import { getPracticePreview, practicePreviewKey, startPractice } from '@/lib/weakness/weakness-api';
import type { PracticePreview as Preview } from '@/lib/weakness/weakness-api';

function errorText(failure: unknown): string {
  const body = failure instanceof ApiError ? failure.body : undefined;
  return practiceErrorText(
    body?.code ?? 'UPSTREAM_UNAVAILABLE',
    (body?.details ?? {}) as Record<string, unknown>,
  );
}

/** What a practice would train, before anything is created (US2, FR-013). */
export function PracticePreview() {
  const query = useQuery({ queryKey: practicePreviewKey, queryFn: getPracticePreview, retry: 1 });

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 py-8 sm:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{WEAKNESS_COPY.practice}</h1>
        <p className="text-muted-foreground">{WEAKNESS_COPY.previewIntro}</p>
      </header>

      {query.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {WEAKNESS_COPY.previewLoading}
        </p>
      )}
      {query.isError && (
        <div role="status" className="flex items-center gap-3 text-sm text-muted-foreground">
          <span>{WEAKNESS_COPY.previewUnavailable}</span>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-accent"
          >
            {WEAKNESS_COPY.retry}
          </button>
        </div>
      )}
      {query.data && !query.data.canStart && <WeaknessEmpty needed={0} />}
      {query.data?.canStart && (
        <>
          <PreviewContent preview={query.data} />
          <StartActions />
        </>
      )}
    </section>
  );
}

function PreviewContent({ preview }: { preview: Preview }) {
  return (
    <div data-testid="practice-preview" className="flex flex-col gap-6">
      <PreviewSection id="practice-focus" heading={WEAKNESS_COPY.focusHeading}>
        <ul className="flex flex-col gap-3">
          {preview.focus.map((item) => (
            <li key={item.key} data-testid="practice-focus" className="rounded-xl bg-muted/50 p-3">
              <p className="font-medium">{item.nameVi}</p>
              <p className="text-sm text-muted-foreground">{item.hintVi}</p>
            </li>
          ))}
        </ul>
      </PreviewSection>
      {preview.reviewWords.length > 0 && (
        <PreviewSection id="practice-words" heading={WEAKNESS_COPY.wordsHeading}>
          <ul data-testid="practice-words" lang="en" className="flex flex-wrap gap-2 text-sm">
            {preview.reviewWords.map((word) => (
              <li key={word} className="rounded-full bg-brand-soft px-3 py-1 text-brand-ink">
                {word}
              </li>
            ))}
          </ul>
        </PreviewSection>
      )}
      {preview.pronunciation.length > 0 && (
        <PreviewSection id="practice-sounds" heading={WEAKNESS_COPY.pronunciationHeading}>
          <p className="text-sm text-muted-foreground">{WEAKNESS_COPY.pronunciationHint}</p>
          <ul data-testid="practice-pronunciation" className="flex flex-col gap-2 text-sm">
            {preview.pronunciation.map((item) => (
              <li key={item.word}>
                <Link
                  lang="en"
                  href={buildPronunciationPracticeUrl(item.text) ?? '/pronunciation'}
                  className="font-medium break-words underline underline-offset-4"
                >
                  {item.text}
                </Link>
              </li>
            ))}
          </ul>
        </PreviewSection>
      )}
    </div>
  );
}

function PreviewSection({
  id,
  heading,
  children,
}: {
  id: string;
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm"
    >
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        {heading}
      </h2>
      {children}
    </section>
  );
}

/** **Bắt đầu** makes the topic and the session; **Để sau** leaves with nothing made. */
function StartActions() {
  const router = useRouter();
  const sent = useRef(false); // a second click can come before the button is drawn disabled
  const start = useMutation({
    mutationFn: startPractice,
    onError: () => {
      sent.current = false;
    },
  });

  const onStart = () => {
    if (sent.current) return;
    sent.current = true;
    // Given to `mutate`, so it does not run after the learner has left with "Để sau".
    start.mutate(undefined, { onSuccess: (session) => router.push(`/talk/${session.id}`) });
  };
  const busy = start.isPending || start.isSuccess;

  return (
    <div className="flex flex-col gap-3">
      {start.isError && (
        <p role="alert" data-testid="practice-error" className="text-sm text-destructive">
          {errorText(start.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={onStart}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50"
        >
          {busy ? WEAKNESS_COPY.starting : WEAKNESS_COPY.start}
        </button>
        <Link
          href="/weaknesses"
          className="rounded-xl border px-5 py-2.5 text-sm font-medium hover:bg-accent"
        >
          {WEAKNESS_COPY.later}
        </Link>
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            {WEAKNESS_COPY.startingHint}
          </p>
        )}
      </div>
    </div>
  );
}
