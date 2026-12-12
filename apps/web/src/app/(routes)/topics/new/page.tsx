import type { Metadata } from 'next';

import { TopicEditor } from '@/components/topics/topic-editor';

export const metadata: Metadata = { title: 'Tạo chủ đề của riêng bạn' };

export default function NewTopicPage() {
  return <TopicEditor />;
}
