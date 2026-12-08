import type { Metadata } from 'next';

import { SessionList } from '@/components/conversation/session-list';

export const metadata: Metadata = { title: 'Lịch sử' };

export default function HistoryPage() {
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Lịch sử</h1>
        <p className="text-muted-foreground">Xem lại các cuộc trò chuyện của bạn.</p>
      </header>
      <SessionList />
    </section>
  );
}
