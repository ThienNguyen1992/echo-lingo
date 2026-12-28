'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AudioLines,
  Clock,
  Flame,
  Gauge,
  History,
  LibraryBig,
  MessagesSquare,
  Mic,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { NextStepCard } from '@/components/dashboard/next-step-card';
import { ProgressChart } from '@/components/dashboard/progress-chart';
import { RecentSessions } from '@/components/dashboard/recent-sessions';
import { WeaknessCard } from '@/components/dashboard/weakness-card';
import { Mascot } from '@/components/mascot';
import { DueCard } from '@/components/review/due-card';
import { ApiError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { DASHBOARD_COPY } from '@/lib/progress/copy';
import { getLearnerProgress, learnerProgressKey } from '@/lib/progress/progress-api';
import type { LearnerProgress, ProgressDays } from '@/lib/progress/progress-api';
import { cn } from '@/lib/utils';

const ACTIONS = [
  {
    href: '/talk',
    icon: MessagesSquare,
    title: 'Luyện nói',
    text: 'Bắt đầu một cuộc trò chuyện mới với bạn AI.',
  },
  {
    href: '/topics',
    icon: LibraryBig,
    title: 'Chủ đề',
    text: 'Chọn tình huống có sẵn hoặc tự tạo chủ đề của riêng bạn.',
  },
  {
    href: '/pronunciation',
    icon: AudioLines,
    title: 'Phát âm',
    text: 'Luyện phát âm từng câu và nhận gợi ý sửa lỗi.',
  },
  {
    href: '/history',
    icon: History,
    title: 'Lịch sử',
    text: 'Xem lại những cuộc trò chuyện trước đây của bạn.',
  },
] as const;

/** The learner's landing screen after sign-in: progress dashboard, recent sessions, and quick actions (FB-23). */
export function DashboardView() {
  const { user } = useAuth();
  const [days, setDays] = useState<ProgressDays>(7);
  const progress = useQuery({
    queryKey: learnerProgressKey(days),
    queryFn: () => getLearnerProgress(days),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 1,
  });
  const name = user?.profile.displayName;

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-8 py-8 sm:py-10">
      <header className="rise-in flex items-center gap-5 rounded-3xl border bg-brand-soft p-6">
        <Mascot mood="hello" className="w-24" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-3xl font-bold tracking-tight">Tổng quan</h1>
          <p className="break-words text-brand-ink">
            {name ? `Chào ${name}, ` : ''}hôm nay bạn muốn luyện gì?
          </p>
        </div>
      </header>

      <NextStepCard />

      <DueCard />

      <WeaknessCard />

      <ProgressSection days={days} onDaysChange={setDays} progress={progress} />

      <RecentSessions />

      <ul className="rise-in-list grid gap-4 sm:grid-cols-2">
        {ACTIONS.map(({ href, icon: Icon, title, text }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex h-full items-start gap-4 rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
                <Icon aria-hidden className="size-6" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-semibold">{title}</span>
                <span className="text-sm text-muted-foreground">{text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProgressSection({
  days,
  onDaysChange,
  progress,
}: {
  days: ProgressDays;
  onDaysChange: (days: ProgressDays) => void;
  progress: ReturnType<typeof useQuery<LearnerProgress>>;
}) {
  return (
    <section aria-labelledby="dashboard-progress-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="dashboard-progress-heading" className="text-xl font-semibold">
          {DASHBOARD_COPY.progressHeading}
        </h2>
        <div role="group" aria-label={DASHBOARD_COPY.windowLabel} className="flex gap-1.5">
          {([7, 30] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={days === option}
              onClick={() => onDaysChange(option)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                days === option
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-card hover:bg-accent',
              )}
            >
              {option === 7 ? DASHBOARD_COPY.days7 : DASHBOARD_COPY.days30}
            </button>
          ))}
        </div>
      </div>

      {progress.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {DASHBOARD_COPY.loadingProgress}
        </p>
      )}
      {progress.isError && (
        <p role="status" className="text-sm text-muted-foreground">
          {DASHBOARD_COPY.unavailableProgress}
        </p>
      )}
      {progress.data && <ProgressBody data={progress.data} />}
    </section>
  );
}

function ProgressBody({ data }: { data: LearnerProgress }) {
  const hasAttempts = data.series.some((entry) => entry.pronunciationAttempts > 0);
  const isEmpty = data.totalSessions === 0 && !hasAttempts;
  const kpis = [
    {
      icon: Flame,
      label: DASHBOARD_COPY.streakLabel,
      value: `${data.streak} ${DASHBOARD_COPY.streakUnit}`,
    },
    {
      icon: Clock,
      label: DASHBOARD_COPY.minutesLabel,
      value: `${Math.round(data.totalMinutes * 10) / 10} ${DASHBOARD_COPY.minutesUnit}`,
      hint: `${data.totalSessions} ${DASHBOARD_COPY.sessionsSublabel}`,
    },
    {
      icon: Gauge,
      label: DASHBOARD_COPY.wpmLabel,
      value:
        data.wpmAvg !== null
          ? `${Math.round(data.wpmAvg)} ${DASHBOARD_COPY.wpmUnit}`
          : DASHBOARD_COPY.missingMetric,
    },
    {
      icon: Mic,
      label: DASHBOARD_COPY.pronunciationLabel,
      value:
        data.pronunciationAvg !== null
          ? `${Math.round(data.pronunciationAvg)}/100`
          : DASHBOARD_COPY.missingMetric,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <dl
        data-testid="dashboard-summary"
        className="rise-in-list grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {kpis.map(({ icon: Icon, label, value, hint }) => (
          <div key={label} className="rounded-2xl border bg-card p-4 shadow-sm">
            <dt className="flex items-center gap-2 text-xs text-muted-foreground">
              <Icon aria-hidden className="size-5 shrink-0 text-brand-ink" />
              {label}
            </dt>
            <dd className="mt-2 text-xl font-bold">{value}</dd>
            {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
          </div>
        ))}
      </dl>

      {isEmpty && (
        <div
          data-testid="dashboard-empty"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed bg-card p-4 text-sm"
        >
          <div>
            <p className="font-medium">{DASHBOARD_COPY.emptyTitle}</p>
            <p className="text-muted-foreground">{DASHBOARD_COPY.emptyHint}</p>
          </div>
          <Link
            href="/talk"
            className="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
          >
            {DASHBOARD_COPY.emptyCta}
          </Link>
        </div>
      )}

      <ProgressChart series={data.series} days={data.days} />
    </div>
  );
}
