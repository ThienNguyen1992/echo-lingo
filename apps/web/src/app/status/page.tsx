import type { Metadata } from 'next';

import { AiActivityBoard } from '@/components/ai-activity-board';
import { StatusBoard } from '@/components/status-board';

export const metadata: Metadata = { title: 'Trạng thái hệ thống' };

export default function StatusPage() {
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">Trạng thái hệ thống</h1>
        <p className="text-muted-foreground">
          Tình trạng của từng thành phần, tự cập nhật mỗi 5 giây.
        </p>
      </header>
      <StatusBoard />
      <AiActivityBoard />
    </section>
  );
}
