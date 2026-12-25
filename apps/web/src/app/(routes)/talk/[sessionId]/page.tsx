import type { Metadata } from 'next';

import { ConversationView } from '@/components/conversation/conversation-view';

export const metadata: Metadata = { title: 'Trò chuyện' };

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  return <ConversationView sessionId={sessionId} />;
}
