import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Tổng quan' };

export default function DashboardPage() {
  return (
    <PlaceholderPage
      title="Tổng quan"
      description="Chuỗi ngày học, thời gian luyện nói và tiến bộ gần đây."
    />
  );
}
