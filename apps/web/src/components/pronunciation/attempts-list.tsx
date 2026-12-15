import type { AttemptRecord } from '@/lib/pronunciation/attempts';
import { ATTEMPTS_NOTE, ATTEMPTS_TITLE, scoreLabel } from '@/lib/pronunciation/labels';

interface AttemptsListProps {
  attempts: readonly AttemptRecord[];
  /** The 1-based place of a sentence in its group, from its id. */
  placeOf(sentenceId: string): number;
}

/** T067: the visit's scored attempts, in order. Nothing here is stored. */
export function AttemptsList({ attempts, placeOf }: AttemptsListProps) {
  if (attempts.length === 0) return null;
  return (
    <section aria-label={ATTEMPTS_TITLE} className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{ATTEMPTS_TITLE}</h2>
      <ol className="flex flex-col gap-1 text-sm">
        {attempts.map((attempt) => (
          <li
            key={attempt.number}
            className="flex flex-wrap gap-x-3 rounded-lg border bg-card px-3 py-2"
          >
            <span className="font-medium">Lần {attempt.number}</span>
            <span>Câu {placeOf(attempt.sentenceId)}</span>
            <span>
              {attempt.overall}/100 · {scoreLabel(attempt.overall).label}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">{ATTEMPTS_NOTE}</p>
    </section>
  );
}
