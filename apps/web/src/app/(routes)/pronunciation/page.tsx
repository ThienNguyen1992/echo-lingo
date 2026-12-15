import type { Metadata } from 'next';

import { CategoryGrid } from '@/components/pronunciation/category-grid';

export const metadata: Metadata = { title: 'Phát âm' };

export default function PronunciationPage() {
  return <CategoryGrid />;
}
