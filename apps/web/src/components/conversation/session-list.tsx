'use client';

import { SessionPage } from '@echo-lingo/contracts';
import type { SessionSummary } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { DeleteRecordings } from '@/components/conversation/delete-recordings';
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
      <p role="alert" className="text-sm text-destructive">
        {conversationErrorText(code ?? 'UPSTREAM_UNAVAILABLE')}
      </p>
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
    <li className="flex flex-col gap-1">
      <Link
        href={`/talk/${session.id}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-4 hover:bg-accent"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-medium" title={label}>
            {label}
          </span>
          <time dateTime={session.startedAt} className="text-sm text-muted-foreground">
            {dateFormat.format(new Date(session.startedAt))}
          </time>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3 text-sm text-muted-foreground">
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
          className="self-end px-1 text-sm underline underline-offset-2"
        >
          Lỗi trong buổi này
        </Link>
      )}
    </li>
  );
}

function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  return (
    <nav aria-label="Phân trang" className="flex items-center justify-between text-sm">
      <button
        type="button"
        onClick={() => onPage(page - 1)}
        disabled={page <= 1}
        className="rounded-lg border bg-card px-3 py-1.5 disabled:opacity-50"
      >
        Trang trước
      </button>
      <span>
        Trang {page}/{pages}
      </span>
      <button
        type="button"
        onClick={() => onPage(page + 1)}
        disabled={page >= pages}
        className="rounded-lg border bg-card px-3 py-1.5 disabled:opacity-50"
      >
        Trang sau
      </button>
    </nav>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border bg-card p-5">
      <p className="text-muted-foreground">Bạn chưa có cuộc trò chuyện nào.</p>
      <Link
        href="/talk"
        className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
      >
        Bắt đầu trò chuyện tự do
      </Link>
    </div>
  );
}
