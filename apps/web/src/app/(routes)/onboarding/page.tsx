import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Thiết lập ban đầu' };

export default function OnboardingPage() {
  return (
    <PlaceholderPage
      title="Thiết lập ban đầu"
      description="Chọn trình độ (CEFR) và mục tiêu học tập của bạn."
    />
  );
}
