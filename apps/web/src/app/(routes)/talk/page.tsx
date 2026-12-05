import type { Metadata } from 'next';

import { StartTalk } from '@/components/conversation/start-talk';

export const metadata: Metadata = { title: 'Luyện nói' };

export default function TalkPage() {
  return <StartTalk />;
}
