import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Lịch sử' };

export default function HistoryPage() {
  return (
    <PlaceholderPage
      title="Lịch sử"
      description="Xem lại các buổi luyện nói và báo cáo sau mỗi buổi."
    />
  );
}
