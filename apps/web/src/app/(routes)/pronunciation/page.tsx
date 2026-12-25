import type { Metadata } from 'next';

import { CategoryGrid } from '@/components/pronunciation/category-grid';
import { parsePracticeSentenceParam } from '@/lib/report/pronunciation-link';

export const metadata: Metadata = { title: 'Phát âm' };

export default async function PronunciationPage({
  searchParams,
}: {
  searchParams: Promise<{ text?: string | string[] }>;
}) {
  const { text } = await searchParams;
  return <CategoryGrid initialSentence={parsePracticeSentenceParam(text)} />;
}
