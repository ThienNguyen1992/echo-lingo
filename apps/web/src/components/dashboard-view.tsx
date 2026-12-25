'use client';

import { useQuery } from '@tanstack/react-query';
import { AudioLines, History, LibraryBig, MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { ProgressChart } from '@/components/dashboard/progress-chart';
import { RecentSessions } from '@/components/dashboard/recent-sessions';
import { WeaknessCard } from '@/components/dashboard/weakness-card';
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
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Tổng quan</h1>
        <p className="text-muted-foreground">
          {name ? `Chào ${name}, ` : ''}hôm nay bạn muốn luyện gì?
        </p>
      </header>

      <DueCard />

      <WeaknessCard />

      <ProgressSection days={days} onDaysChange={setDays} progress={progress} />

      <RecentSessions />

      <ul className="grid gap-4 sm:grid-cols-2">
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
    { label: DASHBOARD_COPY.streakLabel, value: `${data.streak} ${DASHBOARD_COPY.streakUnit}` },
    {
      label: DASHBOARD_COPY.minutesLabel,
      value: `${Math.round(data.totalMinutes * 10) / 10} ${DASHBOARD_COPY.minutesUnit}`,
      hint: `${data.totalSessions} ${DASHBOARD_COPY.sessionsSublabel}`,
    },
    {
      label: DASHBOARD_COPY.wpmLabel,
      value:
        data.wpmAvg !== null
          ? `${Math.round(data.wpmAvg)} ${DASHBOARD_COPY.wpmUnit}`
          : DASHBOARD_COPY.missingMetric,
    },
    {
      label: DASHBOARD_COPY.pronunciationLabel,
      value:
        data.pronunciationAvg !== null
          ? `${Math.round(data.pronunciationAvg)}/100`
          : DASHBOARD_COPY.missingMetric,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <dl data-testid="dashboard-summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-2xl border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{kpi.label}</dt>
            <dd className="mt-1 text-xl font-bold">{kpi.value}</dd>
            {kpi.hint && <p className="mt-0.5 text-xs text-muted-foreground">{kpi.hint}</p>}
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
