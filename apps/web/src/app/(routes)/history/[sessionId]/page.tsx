import type { Metadata } from 'next';

import { SessionMistakesPage } from '@/components/corrections/session-mistakes-page';
import { REPORT_COPY } from '@/lib/report/copy';

export const metadata: Metadata = { title: REPORT_COPY.pageTitle };

export default async function SessionMistakesRoute({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  return <SessionMistakesPage sessionId={sessionId} />;
}
