import type { Metadata } from 'next';

import { TopicDetail } from '@/components/topics/topic-detail';

export const metadata: Metadata = { title: 'Chủ đề' };

export default async function TopicPage({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = await params;
  return <TopicDetail topicId={topicId} />;
}
