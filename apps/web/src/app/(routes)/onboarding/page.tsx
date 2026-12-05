import type { Metadata } from 'next';

import { OnboardingForm } from '@/components/onboarding/onboarding-form';

export const metadata: Metadata = { title: 'Thiết lập ban đầu' };

/**
 * T046 (User Story 3). Kept in the `(routes)` group, not `app/onboarding/` as tasks.md says, so
 * the same RequireSession layout guards it; the URL is still /onboarding.
 */
export default function OnboardingPage() {
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Chào mừng bạn đến với EchoLingo!</h1>
        <p className="text-muted-foreground">
          Cho chúng tôi biết trình độ và mục tiêu để chọn chủ đề, tốc độ nói phù hợp với bạn.
        </p>
      </header>
      <OnboardingForm />
    </section>
  );
}
