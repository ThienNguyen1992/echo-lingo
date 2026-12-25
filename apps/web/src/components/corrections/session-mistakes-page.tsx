import Link from 'next/link';

import { SessionMistakes } from '@/components/corrections/session-mistakes';
import { SessionReport } from '@/components/report/session-report';
import { REPORT_COPY } from '@/lib/report/copy';

/** T044 + FB-17..21: the History view of one session (report overview, corrections, vocabulary, transcript, and mistakes). */
export function SessionMistakesPage({ sessionId }: { sessionId: string }) {
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-8 py-10">
      <nav aria-label="Điều hướng" className="flex flex-wrap items-center gap-4 text-sm">
        <Link href="/history" className="underline underline-offset-2">
          ← Lịch sử
        </Link>
        <Link href={`/talk/${sessionId}`} className="underline underline-offset-2">
          Xem lại cuộc trò chuyện
        </Link>
      </nav>
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{REPORT_COPY.pageTitle}</h1>
      </header>
      <SessionReport sessionId={sessionId} />
      <SessionMistakes sessionId={sessionId} />
    </section>
  );
}
