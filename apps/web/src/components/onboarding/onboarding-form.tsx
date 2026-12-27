'use client';

import { Me } from '@echo-lingo/contracts';
import type { CefrLevel, LearningGoal } from '@echo-lingo/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ServerError } from '@/components/auth/form-parts';
import { GoalChoice, LevelChoice } from '@/components/onboarding/choices';
import { apiPatch } from '@/lib/api-client';
import { authErrorMessage } from '@/lib/auth/messages';
import { sessionUpdated } from '@/lib/auth-store';
import { DEFAULT_AFTER_LOGIN } from '@/lib/route-guard';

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
      <LevelChoice
        value={level}
        onChange={setLevel}
        hint="Chưa chắc? Hãy chọn A2. Ở A1 và A2, bạn AI sẽ nói chậm hơn. Bạn có thể đổi trình độ và tốc độ sau trong Cài đặt."
      />
      <GoalChoice value={goals} onToggle={toggleGoal} />

      {error && <ServerError>{error}</ServerError>}

      <button
        type="submit"
        disabled={!level || goals.length === 0 || busy}
        className="w-fit rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
      >
        {busy ? 'Đang lưu…' : 'Bắt đầu luyện nói'}
      </button>
    </form>
  );
}
