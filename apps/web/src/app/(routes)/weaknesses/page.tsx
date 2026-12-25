import type { Metadata } from 'next';

import { WeaknessList } from '@/components/weakness/weakness-list';

export const metadata: Metadata = { title: 'Điểm yếu' };

export default function WeaknessesPage() {
  return <WeaknessList />;
}
