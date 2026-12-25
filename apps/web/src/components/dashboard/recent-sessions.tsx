'use client';

import { SessionPage } from '@echo-lingo/contracts';
import type { SessionSummary } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { apiAuthed, ApiError } from '@/lib/api-client';
import { formatDuration, sessionLabel } from '@/lib/conversation/messages';
import { DASHBOARD_COPY } from '@/lib/progress/copy';

const RECENT_LIMIT = 5;
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/** Recent sessions card list on `/dashboard` linking ended sessions straight to their report (FB-23). */
export function RecentSessions() {
  const sessions = useQuery({
    queryKey: ['sessions', 'recent'],
    queryFn: () => apiAuthed('/api/sessions?page=1', SessionPage),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 1,
    staleTime: 0,
  });

  if (sessions.isPending || sessions.isError) return null;
  const items = sessions.data.items.slice(0, RECENT_LIMIT);

  return (
    <section aria-labelledby="recent-sessions-heading" className="flex flex-col gap-3">
      <h2 id="recent-sessions-heading" className="text-lg font-semibold">
        {DASHBOARD_COPY.recentHeading}
      </h2>
      {items.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          {DASHBOARD_COPY.recentEmpty}
        </p>
      ) : (
        <ul data-testid="recent-sessions-list" className="flex flex-col gap-2">
          {items.map((session) => (
            <RecentRow key={session.id} session={session} />
          ))}
        </ul>
      )}
    </section>
  );
}

function RecentRow({ session }: { session: SessionSummary }) {
  const ended = session.status === 'ended';
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3 text-sm">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-medium">{sessionLabel(session)}</span>
        <span className="text-xs text-muted-foreground">
          {dateFormat.format(new Date(session.startedAt))}
          {ended && session.durationSec !== null ? ` · ${formatDuration(session.durationSec)}` : ''}
          {` · ${session.turnCount} lượt`}
        </span>
      </div>
      <Link
        href={ended ? `/history/${session.id}` : `/talk/${session.id}`}
        className="shrink-0 font-medium text-primary underline underline-offset-2"
      >
        {ended ? DASHBOARD_COPY.viewReport : DASHBOARD_COPY.continueTalk}
      </Link>
    </li>
  );
}
