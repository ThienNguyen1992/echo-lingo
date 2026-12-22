'use client';

import { useQuery } from '@tanstack/react-query';

import { PracticeLink } from './practice-link';
import { WeaknessCard } from './weakness-card';
import { WeaknessEmpty } from './weakness-empty';

import { WEAKNESS_COPY } from '@/lib/weakness/copy';
import { getWeaknesses, weaknessesKey } from '@/lib/weakness/weakness-api';
import type { WeaknessProfile } from '@/lib/weakness/weakness-api';

/** The Weaknesses page body: the list, the "improved" line, or the empty state. */
export function WeaknessList() {
  const query = useQuery({ queryKey: weaknessesKey, queryFn: getWeaknesses, retry: 1 });

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 py-8 sm:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{WEAKNESS_COPY.pageTitle}</h1>
        <p className="text-muted-foreground">{WEAKNESS_COPY.intro}</p>
      </header>

      {query.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {WEAKNESS_COPY.loading}
        </p>
      )}
      {query.isError && (
        <div role="status" className="flex items-center gap-3 text-sm text-muted-foreground">
          <span>{WEAKNESS_COPY.unavailable}</span>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-accent"
          >
            {WEAKNESS_COPY.retry}
          </button>
        </div>
      )}
      {query.data && <WeaknessBody profile={query.data} />}
    </section>
  );
}

function WeaknessBody({ profile }: { profile: WeaknessProfile }) {
  return (
    <>
      {profile.weaknesses.length === 0 ? (
        <WeaknessEmpty needed={profile.needed} />
      ) : (
        <>
          <PracticeLink />
          <ul data-testid="weakness-list" className="flex flex-col gap-4">
            {profile.weaknesses.map((weakness) => (
              <WeaknessCard key={weakness.key} weakness={weakness} />
            ))}
          </ul>
        </>
      )}
      {profile.improved.length > 0 && (
        <section
          data-testid="weakness-improved"
          aria-labelledby="weakness-improved-heading"
          className="flex flex-col gap-2 rounded-2xl border bg-card p-4 text-sm"
        >
          <h2 id="weakness-improved-heading" className="font-semibold">
            {WEAKNESS_COPY.improvedHeading}
          </h2>
          <p className="text-muted-foreground">{WEAKNESS_COPY.improvedHint}</p>
          <ul className="flex flex-wrap gap-2">
            {profile.improved.map((item) => (
              <li key={item.key} className="rounded-full bg-brand-soft px-3 py-1 text-brand-ink">
                {item.nameVi}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
