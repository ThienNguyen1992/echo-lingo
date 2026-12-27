import type { Metadata } from 'next';

import { DrillView } from '@/components/pronunciation/drill-view';
import { drillSounds } from '@/lib/pronunciation/drill';

export const metadata: Metadata = { title: 'Luyện âm yếu' };

export default async function DrillPage({
  searchParams,
}: {
  searchParams: Promise<{ sounds?: string | string[] }>;
}) {
  const { sounds } = await searchParams;
  return <DrillView sounds={drillSounds(sounds)} />;
}
