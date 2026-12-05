'use client';

import { CEFR_LEVELS, LEARNING_GOALS, Me } from '@echo-lingo/contracts';
import type { CefrLevel, LearningGoal } from '@echo-lingo/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ServerError } from '@/components/auth/form-parts';
import { apiPatch } from '@/lib/api-client';
import { authErrorMessage } from '@/lib/auth/messages';
import { sessionUpdated } from '@/lib/auth-store';
import { GOAL_COPY, LEVEL_COPY, SUGGESTED_LEVEL } from '@/lib/onboarding-copy';
import { DEFAULT_AFTER_LOGIN } from '@/lib/route-guard';
import { cn } from '@/lib/utils';

const card =
  'flex cursor-pointer gap-3 rounded-lg border p-3 hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-accent';

/**
 * T046: first sign-in — the learner picks a CEFR level (A2 is suggested, nothing is pre-selected)
 * and at least one goal. Saving sets Profile.onboardingCompleted; the gateway's new token
 * (`onb=true`) is picked up by the API client.
 */
export function OnboardingForm() {
  const router = useRouter();
  const [level, setLevel] = useState<CefrLevel | null>(null);
  const [goals, setGoals] = useState<LearningGoal[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleGoal = (goal: LearningGoal) =>
    setGoals((current) =>
      current.includes(goal) ? current.filter((g) => g !== goal) : [...current, goal],
    );

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!level || goals.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const me = await apiPatch('/api/users/me', { cefrLevel: level, goals }, Me);
      sessionUpdated({ user: me });
      router.replace(DEFAULT_AFTER_LOGIN);
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-8">
      <LevelChoice value={level} onChange={setLevel} />
      <GoalChoice value={goals} onToggle={toggleGoal} />

      {error && <ServerError>{error}</ServerError>}

      <button
        type="submit"
        disabled={!level || goals.length === 0 || busy}
        className="w-fit rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
      >
        {busy ? 'Đang lưu…' : 'Bắt đầu luyện nói'}
      </button>
    </form>
  );
}

function LevelChoice({
  value: selected,
  onChange,
}: {
  value: CefrLevel | null;
  onChange: (level: CefrLevel) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">1. Trình độ tiếng Anh hiện tại của bạn</legend>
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
      <p className="text-sm text-muted-foreground">
        Chưa chắc? Hãy chọn {SUGGESTED_LEVEL} — bạn có thể đổi sau trong Cài đặt.
      </p>
    </fieldset>
  );
}

function GoalChoice({
  value,
  onToggle,
}: {
  value: readonly LearningGoal[];
  onToggle: (goal: LearningGoal) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">2. Bạn học để làm gì? (chọn ít nhất một)</legend>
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
    </fieldset>
  );
}
