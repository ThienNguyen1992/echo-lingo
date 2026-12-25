import type { Metadata } from 'next';

import { PracticeView } from '@/components/pronunciation/practice-view';

export const metadata: Metadata = { title: 'Luyện phát âm' };

export default async function PronunciationCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  return <PracticeView categoryId={category} />;
}
