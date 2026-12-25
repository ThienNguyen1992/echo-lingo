import { CEFR_LEVELS, LEARNING_GOALS } from '@echo-lingo/contracts';
import type { CefrLevel, LearningGoal } from '@echo-lingo/contracts';

import { GOAL_COPY, LEVEL_COPY, SUGGESTED_LEVEL } from '@/lib/onboarding-copy';
import { cn } from '@/lib/utils';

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
          <label key={value} className={card}>
            <input
              type="radio"
              name="cefrLevel"
              value={value}
              checked={selected === value}
              onChange={() => onChange(value)}
              className="mt-1"
            />
            <span className="flex flex-col gap-1">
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
          <label key={goal} className={cn(card, 'items-center')}>
            <input
              type="checkbox"
              name="goals"
              value={goal}
              checked={value.includes(goal)}
              onChange={() => onToggle(goal)}
            />
            <span>{GOAL_COPY[goal]}</span>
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
