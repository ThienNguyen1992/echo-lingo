import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Phát âm' };

export default function PronunciationPage() {
  return (
    <PlaceholderPage title="Phát âm" description="Luyện phát âm từng câu và nhận gợi ý sửa lỗi." />
  );
}
