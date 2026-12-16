import Link from 'next/link';

import { SessionMistakes } from '@/components/corrections/session-mistakes';

/** T044: the History view of one session: the list of its mistakes and a way back. */
export function SessionMistakesPage({ sessionId }: { sessionId: string }) {
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 py-10">
      <nav aria-label="Điều hướng" className="flex flex-wrap items-center gap-4 text-sm">
        <Link href="/history" className="underline underline-offset-2">
          ← Lịch sử
        </Link>
        <Link href={`/talk/${sessionId}`} className="underline underline-offset-2">
          Xem lại cuộc trò chuyện
        </Link>
      </nav>
      <SessionMistakes sessionId={sessionId} />
    </section>
  );
}
