import type { Metadata } from 'next';

import { TopicEditor } from '@/components/topics/topic-editor';

export const metadata: Metadata = { title: 'Tạo chủ đề của riêng bạn' };

export default async function NewTopicPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; from?: string }>;
}) {
  const { edit, from } = await searchParams;
  return <TopicEditor editId={edit} fromId={from} />;
}
