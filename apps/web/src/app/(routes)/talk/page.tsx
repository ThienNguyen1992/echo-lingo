import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Luyện nói' };

export default function TalkPage() {
  return (
    <PlaceholderPage title="Luyện nói" description="Trò chuyện bằng giọng nói với người bạn AI." />
  );
}
