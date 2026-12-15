import type { Metadata } from 'next';

import { CategoryList } from '@/components/pronunciation/category-list';

export const metadata: Metadata = { title: 'Phát âm' };

export default function PronunciationPage() {
  return <CategoryList />;
}
