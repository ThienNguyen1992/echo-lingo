import type { Metadata } from 'next';

import { TopicsTabs } from '@/components/topics/my-topics';

export const metadata: Metadata = { title: 'Chủ đề' };

export default async function TopicsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  return <TopicsTabs initialTab={tab === 'mine' ? 'mine' : 'library'} />;
}
