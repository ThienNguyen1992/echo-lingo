'use client';

import { SessionPage } from '@echo-lingo/contracts';
import type { SessionSummary } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { DeleteRecordings } from '@/components/conversation/delete-recordings';
import { LoadProblem, MascotNote } from '@/components/mascot';
import { Pager } from '@/components/pager';
import { apiAuthed, ApiError } from '@/lib/api-client';
import { conversationErrorText, formatDuration, sessionLabel } from '@/lib/conversation/messages';
import { cn } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/** T069: the learner's conversations, newest first, with a pager and an empty state (FR-019). */
export function SessionList() {
  const [page, setPage] = useState(1);
  const sessions = useQuery({
    queryKey: ['sessions', page],
    queryFn: () => apiAuthed(`/api/sessions?page=${page}`, SessionPage),
    // A conversation may have ended in another tab since the list was last seen.
    staleTime: 0,
  });

  if (sessions.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Đang tải lịch sử…
      </p>
    );
  }
  if (sessions.isError) {
    const code = sessions.error instanceof ApiError ? sessions.error.body?.code : undefined;
    return (
      <LoadProblem onRetry={() => void sessions.refetch()}>
        {conversationErrorText(code ?? 'UPSTREAM_UNAVAILABLE')}
      </LoadProblem>
    );
  }
  const { items, total, pageSize } = sessions.data;
  if (total === 0) return <EmptyState />;

  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex flex-col gap-4">
      <DeleteRecordings />
      <ul aria-label="Các cuộc trò chuyện" className="flex flex-col gap-2">
        {items.map((session) => (
          <SessionRow key={session.id} session={session} />
        ))}
      </ul>
      {pages > 1 && <Pager page={page} pages={pages} onPage={setPage} />}
    </div>
  );
}

function SessionRow({ session }: { session: SessionSummary }) {
  const ended = session.status === 'ended';
  const label = sessionLabel(session);
  return (
    <li className="flex flex-col rounded-lg border bg-card">
      <Link
        href={`/talk/${session.id}`}
        className={cn(
          'flex flex-col gap-2 rounded-t-lg p-4 hover:bg-accent sm:flex-row sm:items-center sm:justify-between',
          !ended && 'rounded-b-lg',
        )}
      >
        <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
          <span className="truncate font-medium" title={label}>
            {label}
          </span>
          <time dateTime={session.startedAt} className="text-sm text-muted-foreground">
            {dateFormat.format(new Date(session.startedAt))}
          </time>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground sm:shrink-0">
          {session.targetWords && (
            <span>
              {session.targetWords.used}/{session.targetWords.total} từ mục tiêu
            </span>
          )}
          {ended && session.durationSec !== null && (
            <span>{formatDuration(session.durationSec)}</span>
          )}
          <span>{session.turnCount} lượt</span>
          <span
            className={cn(
              'rounded-full border px-2 py-0.5 text-xs',
              ended ? 'text-muted-foreground' : 'border-brand-ink text-brand-ink',
            )}
          >
            {ended ? 'Đã kết thúc' : 'Đang mở'}
          </span>
        </div>
      </Link>
      {ended && (
        <Link
          href={`/history/${session.id}`}
          className="rounded-b-lg border-t px-4 py-2 text-right text-sm underline hover:bg-accent"
        >
          Lỗi trong buổi này
        </Link>
      )}
    </li>
  );
}

function EmptyState() {
  return (
    <MascotNote mood="hello">
      <p className="font-medium">Bạn chưa có cuộc trò chuyện nào.</p>
      <p className="text-sm text-muted-foreground">
        Nói xong một buổi, bạn sẽ xem lại lời thoại và báo cáo ở đây.
      </p>
      <Link
        href="/talk"
        className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
      >
        Bắt đầu trò chuyện tự do
      </Link>
    </MascotNote>
  );
}
