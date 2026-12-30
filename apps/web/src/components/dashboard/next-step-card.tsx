'use client';

import { LEARNING_PATH_SIZE } from '@echo-lingo/contracts';
import type { LearningPath } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { TopicCard } from '@/components/topics/topic-card';
import { GOAL_COPY } from '@/lib/onboarding-copy';
import { finishDay } from '@/lib/topics/pace';
import { fetchLearningPath, learningPathKey } from '@/lib/topics/topic-api';
import { cn } from '@/lib/utils';

/** Home page: the learner's next topics for their goals; hides silently on error, like the due card. */
export function NextStepCard() {
  const { data: path } = useQuery({
    queryKey: learningPathKey,
    queryFn: fetchLearningPath,
    retry: false,
  });
  if (!path) return null;

  const { level, startLevel, next } = path;
  const goals = path.goals.map((goal) => GOAL_COPY[goal]).join(', ');
  return (
    <section
      data-testid="dashboard-next-step"
      aria-labelledby="next-step-heading"
      className="flex flex-col gap-4"
    >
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
      <LevelLadder path={path} />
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

/** The whole way from the learner's level to C1, with the pace of the last week. */
function LevelLadder({ path }: { path: LearningPath }) {
  const { levels, level, done, total, thisWeek } = path;
  const day = finishDay(total - done, LEARNING_PATH_SIZE, new Date());
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <ol aria-label="Lộ trình theo trình độ" className="flex flex-wrap gap-2">
        {levels
          .filter((step) => step.total > 0)
          .map((step) => {
            const finished = step.done === step.total;
            const current = !finished && step.level === level;
            return (
              <li
                key={step.level}
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'flex min-w-28 flex-1 flex-col rounded-xl border px-3 py-2 text-sm',
                  current && 'border-primary bg-brand-soft',
                )}
              >
                <span className="font-semibold">{step.level}</span>{' '}
                <span>{finished ? 'Đã xong' : current ? 'Đang luyện' : 'Sắp tới'}</span>{' '}
                <span className="text-muted-foreground">
                  {step.done}/{step.total} chủ đề
                </span>
              </li>
            );
          })}
      </ol>
      <p className="text-sm">
        7 ngày qua: {thisWeek}/{LEARNING_PATH_SIZE} chủ đề.
        {day && ` Giữ nhịp ${LEARNING_PATH_SIZE} chủ đề mỗi tuần thì xong ${level} khoảng ${day}.`}
      </p>
    </div>
  );
}
