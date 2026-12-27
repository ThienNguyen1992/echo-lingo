'use client';

import type { Topic } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { SessionLengthPicker } from '@/components/conversation/session-length-picker';
import { CategoryPicture } from '@/components/topics/category-picture';
import { WordSpeaker } from '@/components/topics/word-speaker';
import { ApiError } from '@/lib/api-client';
import { PARTNER_NAME } from '@/lib/conversation/messages';
import { fetchTopic, startTopic } from '@/lib/topics/topic-api';
import { CATEGORY_LABEL, KIND_LABEL, topicErrorText } from '@/lib/topics/topic-copy';

/** T033 (FR-006, FR-007, FR-010): one topic — roles, setting, goals and words — and Start. */
export function TopicDetail({ topicId }: { topicId: string }) {
  const topic = useQuery({
    queryKey: ['topic', topicId],
    queryFn: () => fetchTopic(topicId),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  if (topic.isPending) {
    return (
      <p role="status" className="py-6 text-sm text-muted-foreground">
        Đang mở chủ đề…
      </p>
    );
  }
  if (topic.isError) {
    const code = topic.error instanceof ApiError ? topic.error.body?.code : undefined;
    return (
      <div className="flex flex-col items-start gap-3 py-6">
        <p role="alert" className="text-sm text-destructive">
          {topicErrorText(code ?? 'UPSTREAM_UNAVAILABLE')}
        </p>
        <Link href="/topics" className="text-sm underline underline-offset-4">
          Quay lại danh sách chủ đề
        </Link>
      </div>
    );
  }
  return <Detail topic={topic.data} />;
}

function Detail({ topic }: { topic: Topic }) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const session = await startTopic(topic);
      router.push(`/talk/${session.id}`);
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.body?.code : undefined;
      setError(topicErrorText(code ?? 'UPSTREAM_UNAVAILABLE'));
      setStarting(false);
    }
  };

  const { scenario } = topic;
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 py-10">
      <Link
        href="/topics"
        className="w-fit text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        ← Tất cả chủ đề
      </Link>
      <Header topic={topic} />

      <ScenarioPanel scenario={scenario} />
      <Words words={topic.targetWords} />

      <div className="flex flex-col items-start gap-3">
        <SessionLengthPicker />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void start()}
            disabled={starting}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {starting ? 'Đang bắt đầu…' : 'Bắt đầu'}
          </button>
          {topic.kind === 'library' && (
            <Link
              href={`/topics/new?from=${topic.id}`}
              className="rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              Tạo bản của tôi
            </Link>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

function Header({ topic }: { topic: Topic }) {
  return (
    <header className="group flex flex-col gap-4 sm:flex-row sm:items-center">
      <CategoryPicture category={topic.category} className="size-24" />
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight break-words">{topic.title}</h1>
        <p className="text-muted-foreground">{topic.summaryVi}</p>
        <p className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span className="rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-brand-ink">
            {topic.level}
          </span>
          <span>{CATEGORY_LABEL[topic.category]}</span>
          <span>{KIND_LABEL[topic.kind]}</span>
        </p>
      </div>
    </header>
  );
}

function ScenarioPanel({ scenario }: { scenario: Topic['scenario'] }) {
  return (
    <>
      <dl className="grid gap-3 rounded-lg border bg-card p-5 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted-foreground">{PARTNER_NAME} đóng vai</dt>
        <dd>{scenario.partnerRole}</dd>
        <dt className="text-muted-foreground">Bạn đóng vai</dt>
        <dd>{scenario.learnerRole}</dd>
        <dt className="text-muted-foreground">Bối cảnh</dt>
        <dd>{scenario.setting}</dd>
      </dl>

      <section aria-labelledby="goals" className="flex flex-col gap-2">
        <h2 id="goals" className="text-lg font-medium">
          Mục tiêu
        </h2>
        <ul className="list-disc pl-5 text-sm">
          {scenario.goals.map((goal) => (
            <li key={goal}>{goal}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Words({ words }: { words: Topic['targetWords'] }) {
  return (
    <section aria-labelledby="words" className="flex flex-col gap-2">
      <h2 id="words" className="text-lg font-medium">
        Từ vựng cần luyện
      </h2>
      <ul aria-label="Từ vựng" className="flex flex-wrap gap-2">
        {words.map((word) => (
          <li
            key={word.text}
            className="flex items-center gap-1 rounded-full border bg-card py-0.5 pl-3 pr-1 text-sm"
          >
            <span>{word.text}</span>
            <WordSpeaker word={word.text} />
          </li>
        ))}
      </ul>
    </section>
  );
}
