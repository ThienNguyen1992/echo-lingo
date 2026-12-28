'use client';

import type { Mistake } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';

import { EarlierMistake } from '@/components/corrections/earlier-mistake';
import { ApiError } from '@/lib/api-client';
import { conversationErrorText } from '@/lib/conversation/messages';
import { getSessionMistakes, sessionMistakesKey } from '@/lib/corrections/api';
import { cardLines } from '@/lib/corrections/cards';
import { kindLabel } from '@/lib/corrections/kind-label';
import { cn } from '@/lib/utils';

/**
 * T044 (feature 012, FR-020): "Lỗi trong buổi này", every mistake of one session in message order,
 * with its kind and whether a card was shown (SC-006). A dismissed mistake is greyed and marked.
 */
export function SessionMistakes({ sessionId }: { sessionId: string }) {
  const mistakes = useQuery({
    queryKey: sessionMistakesKey(sessionId),
    queryFn: () => getSessionMistakes(sessionId),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  return (
    <section aria-labelledby="session-mistakes-title" className="flex flex-col gap-3">
      <h2 id="session-mistakes-title" className="text-xl font-semibold">
        Lỗi trong buổi này
      </h2>
      <Body query={mistakes} />
    </section>
  );
}

function Body({ query }: { query: ReturnType<typeof useQuery<{ mistakes: Mistake[] }>> }) {
  if (query.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Đang tải các lỗi…
      </p>
    );
  }
  if (query.isError) {
    const code = query.error instanceof ApiError ? query.error.body?.code : undefined;
    return (
      <p role="alert" className="text-sm text-destructive">
        {conversationErrorText(code ?? 'UPSTREAM_UNAVAILABLE')}
      </p>
    );
  }
  if (query.data.mistakes.length === 0) {
    return (
      <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
        Buổi này chưa có lỗi nào được ghi lại. Nói thêm nhiều hơn nhé!
      </p>
    );
  }
  return (
    <ul aria-label="Các lỗi" className="flex flex-col gap-3">
      {query.data.mistakes.map((mistake) => (
        <MistakeItem key={mistake.id} mistake={mistake} />
      ))}
    </ul>
  );
}

function MistakeItem({ mistake }: { mistake: Mistake }) {
  const lines = cardLines(mistake);
  return (
    <li
      data-testid="mistake-item"
      data-dismissed={mistake.dismissed}
      className={cn('rounded-xl border bg-card p-3 text-sm', mistake.dismissed && 'opacity-60')}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full border px-2 py-0.5">{kindLabel(mistake.kind)}</span>
        <span className="rounded-full border px-2 py-0.5">
          {mistake.cardShown ? 'Đã hiện thẻ' : 'Không hiện thẻ'}
        </span>
        {mistake.dismissed && (
          <span className="rounded-full border px-2 py-0.5 text-muted-foreground">
            Không phải lỗi
          </span>
        )}
      </div>
      <dl className="flex flex-col gap-1.5">
        {lines.map((line) => (
          <div key={line.key} className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
            <dt className="shrink-0 font-medium text-muted-foreground sm:w-28">{line.label}</dt>
            <dd lang={line.lang} data-line={line.key} className="break-words">
              {line.text}
            </dd>
          </div>
        ))}
      </dl>
      <EarlierMistake earlier={mistake.earlier} />
    </li>
  );
}
