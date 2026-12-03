import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Chủ đề' };

export default function TopicsPage() {
  return (
    <PlaceholderPage
      title="Chủ đề"
      description="Chọn chủ đề hội thoại phù hợp với trình độ của bạn."
    />
  );
}
