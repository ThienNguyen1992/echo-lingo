'use client';

import type { TopicCategory, TopicLevel, TopicPage } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { TopicCard } from '@/components/topics/topic-card';
import { TopicFilters } from '@/components/topics/topic-filters';
import { ApiError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { fetchLibrary } from '@/lib/topics/topic-api';
import { defaultTopicLevel, topicErrorText } from '@/lib/topics/topic-copy';

/** How long typing pauses before the title search is sent. */
const SEARCH_DELAY_MS = 300;

/**
 * T032 (FR-004, FR-005, FR-006): the library of ready-made topics. The level starts on the
 * learner's own (all levels when they have none, C1 for a C2 learner) and can be changed.
 */
export function TopicLibrary() {
  const { user } = useAuth();
  const [level, setLevel] = useState<TopicLevel | ''>(
    () => defaultTopicLevel(user?.profile.cefrLevel) as TopicLevel | '',
  );
  const [category, setCategory] = useState<TopicCategory | ''>('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => setQ(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const topics = useQuery({
    queryKey: ['topics', { level, category, q, page }],
    queryFn: () => fetchLibrary({ level, category, q, page }),
    placeholderData: (previous) => previous,
  });

  const change = <T,>(set: (value: T) => void) => {
    return (value: T) => {
      set(value);
      setPage(1);
    };
  };

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6 py-10">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold tracking-tight">Chủ đề</h1>
          <p className="text-muted-foreground">
            Chọn một tình huống để nhập vai với bạn AI và luyện những từ vựng quan trọng.
          </p>
        </div>
        <Link
          href="/topics/new"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Tạo chủ đề của riêng bạn
        </Link>
      </header>
      <TopicFilters
        level={level}
        category={category}
        q={text}
        onLevel={change(setLevel)}
        onCategory={change(setCategory)}
        onQuery={(value) => {
          setText(value);
          setPage(1);
        }}
      />
      <Results
        topics={topics}
        page={page}
        onPage={setPage}
        onClear={() => {
          setLevel('');
          setCategory('');
          setText('');
          setQ('');
          setPage(1);
        }}
      />
    </section>
  );
}

function Results({
  topics,
  page,
  onPage,
  onClear,
}: {
  topics: UseQueryResult<TopicPage>;
  page: number;
  onPage: (page: number) => void;
  onClear: () => void;
}) {
  if (topics.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Đang tải chủ đề…
      </p>
    );
  }
  if (topics.isError) {
    const code = topics.error instanceof ApiError ? topics.error.body?.code : undefined;
    return (
      <p role="alert" className="text-sm text-destructive">
        {topicErrorText(code ?? 'UPSTREAM_UNAVAILABLE')}
      </p>
    );
  }
  const { items, total, pageSize } = topics.data;
  if (total === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border bg-card p-5">
        <p className="text-muted-foreground">Không có chủ đề nào phù hợp với bộ lọc này.</p>
        <button
          type="button"
          onClick={onClear}
          className="rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-accent"
        >
          Xem tất cả chủ đề
        </button>
      </div>
    );
  }
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Các chủ đề" className="grid gap-3 sm:grid-cols-2">
        {items.map((topic) => (
          <TopicCard key={topic.id} topic={topic} />
        ))}
      </ul>
      {pages > 1 && <Pager page={page} pages={pages} onPage={onPage} />}
    </div>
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
