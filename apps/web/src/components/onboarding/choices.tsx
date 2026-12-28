import { CEFR_LEVELS, LEARNING_GOALS } from '@echo-lingo/contracts';
import type { CefrLevel, LearningGoal } from '@echo-lingo/contracts';
import type { StaticImageData } from 'next/image';

import freeTalk from '@/assets/emoji/free-talk.png';
import goalIelts from '@/assets/emoji/goal-ielts.png';
import goalInterview from '@/assets/emoji/goal-interview.png';
import goalStudyAbroad from '@/assets/emoji/goal-study-abroad.png';
import levelA1 from '@/assets/emoji/level-a1.png';
import levelA2 from '@/assets/emoji/level-a2.png';
import levelB1 from '@/assets/emoji/level-b1.png';
import levelB2 from '@/assets/emoji/level-b2.png';
import levelC1 from '@/assets/emoji/level-c1.png';
import levelC2 from '@/assets/emoji/level-c2.png';
import travel from '@/assets/emoji/travel.png';
import workStudy from '@/assets/emoji/work-study.png';
import { PictureTile } from '@/components/picture-tile';
import { GOAL_COPY, LEVEL_COPY, SUGGESTED_LEVEL } from '@/lib/onboarding-copy';
import { cn } from '@/lib/utils';

const LEVEL_PICTURES: Record<CefrLevel, { image: StaticImageData; tint: string }> = {
  A1: { image: levelA1, tint: 'bg-lime-100 dark:bg-lime-950' },
  A2: { image: levelA2, tint: 'bg-emerald-100 dark:bg-emerald-950' },
  B1: { image: levelB1, tint: 'bg-teal-100 dark:bg-teal-950' },
  B2: { image: levelB2, tint: 'bg-green-100 dark:bg-green-950' },
  C1: { image: levelC1, tint: 'bg-cyan-100 dark:bg-cyan-950' },
  C2: { image: levelC2, tint: 'bg-amber-100 dark:bg-amber-950' },
};

const GOAL_PICTURES: Record<LearningGoal, { image: StaticImageData; tint: string }> = {
  everyday_conversation: { image: freeTalk, tint: 'bg-orange-100 dark:bg-orange-950' },
  travel: { image: travel, tint: 'bg-sky-100 dark:bg-sky-950' },
  job_interview: { image: goalInterview, tint: 'bg-indigo-100 dark:bg-indigo-950' },
  work_communication: { image: workStudy, tint: 'bg-blue-100 dark:bg-blue-950' },
  ielts_speaking: { image: goalIelts, tint: 'bg-violet-100 dark:bg-violet-950' },
  study_abroad: { image: goalStudyAbroad, tint: 'bg-amber-100 dark:bg-amber-950' },
};

/** Choice cards shared by onboarding (T046) and settings (T053). */
export const card =
  'flex cursor-pointer gap-3 rounded-lg border bg-card p-3 hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-accent';

export function LevelChoice({
  value: selected,
  onChange,
  title = '1. Trình độ tiếng Anh hiện tại của bạn',
  hint,
}: {
  value: CefrLevel | null;
  onChange: (level: CefrLevel) => void;
  title?: string;
  hint?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {CEFR_LEVELS.map((value) => (
          <label key={value} className={cn(card, 'group items-start')}>
            <input
              type="radio"
              name="cefrLevel"
              value={value}
              checked={selected === value}
              onChange={() => onChange(value)}
              className="mt-1 shrink-0"
            />
            <PictureTile {...LEVEL_PICTURES[value]} className="size-12 rounded-xl" />
            <span className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">
                {value} · {LEVEL_COPY[value].title}
                {value === SUGGESTED_LEVEL && (
                  <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                    Gợi ý
                  </span>
                )}
              </span>
              <span className="text-sm text-muted-foreground">{LEVEL_COPY[value].description}</span>
            </span>
          </label>
        ))}
      </div>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}

export function GoalChoice({
  value,
  onToggle,
  title = '2. Bạn học để làm gì? (chọn ít nhất một)',
  error,
}: {
  value: readonly LearningGoal[];
  onToggle: (goal: LearningGoal) => void;
  title?: string;
  error?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {LEARNING_GOALS.map((goal) => (
          <label key={goal} className={cn(card, 'group items-center')}>
            <input
              type="checkbox"
              name="goals"
              value={goal}
              checked={value.includes(goal)}
              onChange={() => onToggle(goal)}
              className="shrink-0"
            />
            <PictureTile {...GOAL_PICTURES[goal]} className="size-10 rounded-xl" />
            <span className="min-w-0">{GOAL_COPY[goal]}</span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
