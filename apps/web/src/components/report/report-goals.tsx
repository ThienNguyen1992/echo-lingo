import { REPORT_COPY } from '@/lib/report/copy';
import type { GoalResult } from '@/lib/report/report-api';

/**
 * How the learner did against the goals of their own topic (FR-017): reached with their own sentence
 * as evidence, or not yet with a short hint. No section when the topic had no learner goals.
 */
export function ReportGoals({ results }: { results: readonly GoalResult[] | null }) {
  if (!results || results.length === 0) return null;
  return (
    <section aria-labelledby="report-goals-title" className="flex flex-col gap-3">
      <h2 id="report-goals-title" className="text-xl font-semibold">
        {REPORT_COPY.goalsHeading}
      </h2>
      <ul data-testid="report-goals" className="rise-in-list flex flex-col gap-3">
        {results.map((result) => (
          <li
            key={result.goal}
            data-testid="report-goal"
            data-reached={result.reached}
            className="rounded-xl border bg-card p-4 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span lang="en" className="font-medium break-words">
                {result.goal}
              </span>
              <span
                className={
                  result.reached
                    ? 'rounded-full border border-emerald-600 px-2 py-0.5 text-xs text-emerald-700 dark:text-emerald-400'
                    : 'rounded-full border px-2 py-0.5 text-xs text-muted-foreground'
                }
              >
                {result.reached ? REPORT_COPY.goalReached : REPORT_COPY.goalNotReached}
              </span>
            </div>
            {result.reached && result.evidence && (
              <p lang="en" className="mt-2 break-words text-muted-foreground">
                <span className="font-medium text-foreground">{REPORT_COPY.goalEvidence}: </span>
                {result.evidence}
              </p>
            )}
            {!result.reached && result.hintVi && (
              <p lang="vi" className="mt-2 break-words text-muted-foreground">
                {result.hintVi}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
