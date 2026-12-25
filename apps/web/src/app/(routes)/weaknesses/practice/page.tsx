import type { Metadata } from 'next';

import { PracticePreview } from '@/components/weakness/practice-preview';

export const metadata: Metadata = { title: 'Luyện điểm yếu' };

export default function WeaknessPracticePage() {
  return <PracticePreview />;
}
