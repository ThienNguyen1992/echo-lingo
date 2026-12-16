import type { Metadata } from 'next';

import { SessionMistakesPage } from '@/components/corrections/session-mistakes-page';

export const metadata: Metadata = { title: 'Lỗi trong buổi này' };

export default async function SessionMistakesRoute({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  return <SessionMistakesPage sessionId={sessionId} />;
}
