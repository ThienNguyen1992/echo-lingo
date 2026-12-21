'use client';

import type { TopicCard } from '@echo-lingo/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { SessionLengthPicker } from '@/components/conversation/session-length-picker';
import { TopicLibrary } from '@/components/topics/topic-library';
import { ApiError } from '@/lib/api-client';
import { deleteTopic, fetchMyTopics, startTopic } from '@/lib/topics/topic-api';
import { CATEGORY_LABEL, topicErrorText, wordCountLabel } from '@/lib/topics/topic-copy';
import { cn } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' });

/** T062: switches between the ready-made library and the learner's own topics on `/topics`. */
export function TopicsTabs({ initialTab = 'library' }: { initialTab?: 'library' | 'mine' }) {
  const [tab, setTab] = useState<'library' | 'mine'>(initialTab);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-2 pt-8">
      <div role="tablist" aria-label="Chế độ danh sách chủ đề" className="flex gap-2 border-b pb-3">
        <TabButton active={tab === 'library'} onClick={() => setTab('library')}>
          Thư viện
        </TabButton>
        <TabButton active={tab === 'mine'} onClick={() => setTab('mine')}>
          Chủ đề của tôi
        </TabButton>
      </div>
      {tab === 'library' ? <TopicLibrary /> : <MyTopics />}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'rounded-lg px-3 py-1.5 text-sm font-medium',
        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent',
      )}
    >
      {children}
    </button>
  );
}

/** T062 (FR-021): the learner's own topics, newest first, with start, edit and delete. */
export function MyTopics() {
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const mine = useQuery({
    queryKey: ['topics', 'mine', page],
    queryFn: () => fetchMyTopics(page),
  });

  // Deleting the last topic of the last page leaves that page empty: step back to the new last one.
  const loadedTotal = mine.data?.total;
  const loadedPageSize = mine.data?.pageSize;
  useEffect(() => {
    if (loadedTotal === undefined || loadedPageSize === undefined) return; // still loading this page
    const lastPage = Math.max(1, Math.ceil(loadedTotal / loadedPageSize));
    if (page > lastPage) setPage(lastPage);
  }, [page, loadedTotal, loadedPageSize]);

  if (mine.isPending) {
    return (
      <p role="status" className="py-6 text-sm text-muted-foreground">
        Đang tải chủ đề của bạn…
      </p>
    );
  }
  if (mine.isError) {
    const code = mine.error instanceof ApiError ? mine.error.body?.code : undefined;
    return (
      <p role="alert" className="py-6 text-sm text-destructive">
        {topicErrorText(code ?? 'UPSTREAM_UNAVAILABLE')}
      </p>
    );
  }

  const { items, total, pageSize } = mine.data;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <section className="flex flex-col gap-6 py-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold tracking-tight">Chủ đề của tôi</h1>
          <p className="text-sm text-muted-foreground">
            Các chủ đề bạn đã tự tạo hoặc sao chép để luyện tập lại bất cứ lúc nào.
          </p>
        </div>
        <Link
          href="/topics/new"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Tạo chủ đề của riêng bạn
        </Link>
      </header>
      <SessionLengthPicker />
      {actionError && (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      )}
      {total === 0 ? (
        <EmptyOwnTopics />
      ) : (
        <OwnTopicList
          items={items}
          page={page}
          pages={pages}
          onPage={setPage}
          onError={setActionError}
          onDeleted={() => void queryClient.invalidateQueries({ queryKey: ['topics', 'mine'] })}
        />
      )}
    </section>
  );
}

function EmptyOwnTopics() {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border bg-card p-5">
      <p className="text-sm text-muted-foreground">Bạn chưa có chủ đề riêng nào.</p>
      <Link
        href="/topics/new"
        className="rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-accent"
      >
        Tạo chủ đề của riêng bạn
      </Link>
    </div>
  );
}

function OwnTopicList({
  items,
  page,
  pages,
  onPage,
  onError,
  onDeleted,
}: {
  items: TopicCard[];
  page: number;
  pages: number;
  onPage: (page: number) => void;
  onError: (msg: string | null) => void;
  onDeleted: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Chủ đề của tôi" className="flex flex-col gap-3">
        {items.map((topic) => (
          <OwnTopicRow key={topic.id} topic={topic} onError={onError} onDeleted={onDeleted} />
        ))}
      </ul>
      {pages > 1 && (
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
      )}
    </div>
  );
}

function OwnTopicRow({
  topic,
  onError,
  onDeleted,
}: {
  topic: TopicCard;
  onError: (msg: string | null) => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<'idle' | 'starting' | 'deleting'>('idle');
  const dialog = useRef<HTMLDialogElement>(null);

  const start = async () => {
    setBusy('starting');
    onError(null);
    try {
      const session = await startTopic(topic);
      router.push(`/talk/${session.id}`);
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.body?.code : undefined;
      onError(topicErrorText(code ?? 'UPSTREAM_UNAVAILABLE'));
      setBusy('idle');
    }
  };

  const confirmDelete = async () => {
    dialog.current?.close();
    setBusy('deleting');
    onError(null);
    try {
      await deleteTopic(topic.id);
      onDeleted();
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.body?.code : undefined;
      onError(topicErrorText(code ?? 'UPSTREAM_UNAVAILABLE'));
      setBusy('idle');
    }
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link href={`/topics/${topic.id}`} className="font-medium hover:underline">
          {topic.title}
        </Link>
        <p className="text-sm text-muted-foreground">{topic.summaryVi}</p>
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
          <span className="rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-brand-ink">
            {topic.level}
          </span>
          <span>{CATEGORY_LABEL[topic.category]}</span>
          <span>{wordCountLabel(topic.targetWordCount)}</span>
          <time dateTime={topic.createdAt}>{dateFormat.format(new Date(topic.createdAt))}</time>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void start()}
          disabled={busy !== 'idle'}
          className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {busy === 'starting' ? 'Đang bắt đầu…' : 'Bắt đầu'}
        </button>
        <Link
          href={`/topics/new?edit=${topic.id}`}
          className="rounded-lg border bg-card px-3 py-1.5 text-sm hover:bg-accent"
        >
          Sửa
        </Link>
        <button
          type="button"
          onClick={() => dialog.current?.showModal()}
          disabled={busy !== 'idle'}
          className="rounded-lg border bg-card px-3 py-1.5 text-sm text-destructive hover:bg-accent disabled:opacity-50"
        >
          Xóa
        </button>
      </div>
      <DeleteConfirmDialog
        dialog={dialog}
        title={topic.title}
        onConfirm={() => void confirmDelete()}
      />
    </li>
  );
}

function DeleteConfirmDialog({
  dialog,
  title,
  onConfirm,
}: {
  dialog: React.RefObject<HTMLDialogElement | null>;
  title: string;
  onConfirm: () => void;
}) {
  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-topic-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-lg border bg-card p-5 text-foreground shadow-lg backdrop:bg-black/40"
    >
      <h2 id="delete-topic-title" className="font-semibold">
        Xóa chủ đề này?
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Chủ đề &ldquo;{title}&rdquo; sẽ bị xóa khỏi danh sách. Các cuộc trò chuyện trước đây vẫn giữ
        nguyên nội dung đã luyện.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          autoFocus
          onClick={() => dialog.current?.close()}
          className="rounded-lg border bg-card px-3 py-1.5 text-sm hover:bg-accent"
        >
          Hủy
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-lg bg-destructive px-3 py-1.5 text-sm font-medium text-destructive-foreground hover:opacity-90"
        >
          Xác nhận xóa
        </button>
      </div>
    </dialog>
  );
}
