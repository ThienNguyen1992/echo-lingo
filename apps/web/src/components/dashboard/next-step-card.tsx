'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { TopicCard } from '@/components/topics/topic-card';
import { GOAL_COPY } from '@/lib/onboarding-copy';
import { fetchLearningPath, learningPathKey } from '@/lib/topics/topic-api';

/** Home page: the learner's next topics for their goals; hides silently on error, like the due card. */
export function NextStepCard() {
  const { data: path } = useQuery({
    queryKey: learningPathKey,
    queryFn: fetchLearningPath,
    retry: false,
  });
  if (!path) return null;

  const { done, total, level, startLevel, next } = path;
  const goals = path.goals.map((goal) => GOAL_COPY[goal]).join(', ');
  return (
    <section
      data-testid="dashboard-next-step"
      aria-labelledby="next-step-heading"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="flex flex-col gap-1">
          <h2 id="next-step-heading" className="text-xl font-semibold">
            Bước tiếp theo
          </h2>
          <p className="text-sm text-muted-foreground">
            Mục tiêu: {goals}.{' '}
            <Link href="/settings" className="underline underline-offset-2">
              Đổi mục tiêu
            </Link>
          </p>
          {next.length > 0 && level !== startLevel && (
            <p className="text-sm">
              Bạn đã luyện hết chủ đề {startLevel} cho mục tiêu này. Thử lên {level} nhé!
            </p>
          )}
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span>
            Trình độ {level}: đã luyện {done}/{total} chủ đề
          </span>
          <progress
            value={done}
            max={Math.max(total, 1)}
            className="h-2 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
          />
        </label>
      </div>
      {next.length > 0 ? (
        <ul className="grid gap-4 lg:grid-cols-3">
          {next.map((topic) => (
            <TopicCard key={topic.id} topic={topic} />
          ))}
        </ul>
      ) : (
        <p>
          Bạn đã luyện hết chủ đề có sẵn cho mục tiêu này.{' '}
          <Link href="/topics/new" className="font-semibold underline underline-offset-2">
            Tự tạo chủ đề mới
          </Link>
        </p>
      )}
    </section>
  );
}
