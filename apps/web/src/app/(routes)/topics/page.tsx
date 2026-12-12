import type { Metadata } from 'next';

import { TopicLibrary } from '@/components/topics/topic-library';

export const metadata: Metadata = { title: 'Chủ đề' };

export default function TopicsPage() {
  return <TopicLibrary />;
}
