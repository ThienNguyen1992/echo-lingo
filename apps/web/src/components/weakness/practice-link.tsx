'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { WEAKNESS_COPY } from '@/lib/weakness/copy';
import { getWeaknesses, weaknessesKey } from '@/lib/weakness/weakness-api';

/** "Luyện điểm yếu": opens the preview, which creates nothing yet (FR-012, FR-013). */
export function PracticeLink() {
  return (
    <Link
      href="/weaknesses/practice"
      data-testid="weakness-practice-link"
      className="w-fit rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90"
    >
      {WEAKNESS_COPY.practice}
    </Link>
  );
}

/**
 * The same button at the end of a session report, only for a learner who has a weakness. It is a
 * bonus there: while the list loads, or when it cannot, the report simply has no button.
 */
export function ReportPracticeLink() {
  const profile = useQuery({ queryKey: weaknessesKey, queryFn: getWeaknesses, retry: false });
  if (!profile.data?.weaknesses.length) return null;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">{WEAKNESS_COPY.practiceFromReport}</p>
      <PracticeLink />
    </section>
  );
}
