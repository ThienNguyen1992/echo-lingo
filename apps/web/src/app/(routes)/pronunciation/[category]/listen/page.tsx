import type { Metadata } from 'next';

import { PairTrainer } from '@/components/pronunciation/pair-trainer';

export const metadata: Metadata = { title: 'Nghe và chọn' };

export default async function PronunciationListenPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  return <PairTrainer categoryId={category} />;
}
