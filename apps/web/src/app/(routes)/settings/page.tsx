import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Cài đặt' };

export default function SettingsPage() {
  return (
    <PlaceholderPage title="Cài đặt" description="Hồ sơ, mục tiêu và tuỳ chọn ghi âm của bạn." />
  );
}
