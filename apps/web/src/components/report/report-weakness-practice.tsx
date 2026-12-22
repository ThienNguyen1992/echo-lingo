import type { WeaknessPracticeReport } from '@/lib/report/report-api';
import { WEAKNESS_COPY, practiceCountText } from '@/lib/weakness/copy';

/**
 * "Điểm yếu đã luyện" (feature 014, FR-022): how often each targeted weak point still appeared in
 * this session, zero included, and which are now below the learner's usual. Only on the report of
 * a weakness practice.
 */
export function ReportWeaknessPractice({ practice }: { practice?: WeaknessPracticeReport }) {
  if (!practice) return null;
  const improved = practice.items.filter((item) => practice.improved.includes(item.key));
  return (
    <section
      data-testid="report-weakness-practice"
      aria-labelledby="report-weakness-title"
      className="flex flex-col gap-3"
    >
      <h2 id="report-weakness-title" className="text-xl font-semibold">
        {WEAKNESS_COPY.practisedHeading}
      </h2>
      <ul className="flex flex-col gap-2">
        {practice.items.map((item) => (
          <li
            key={item.key}
            data-testid="report-weakness-item"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 text-sm"
          >
            <span className="font-medium">{item.nameVi}</span>
            <span className="text-muted-foreground">{practiceCountText(item.count)}</span>
          </li>
        ))}
      </ul>
      {improved.length > 0 && (
        <p
          data-testid="report-weakness-improved"
          className="text-sm text-emerald-700 dark:text-emerald-400"
        >
          <span className="font-medium">
            {WEAKNESS_COPY.improvedHeading}: {improved.map((item) => item.nameVi).join(', ')}.
          </span>{' '}
          {WEAKNESS_COPY.practisedImprovedHint}
        </p>
      )}
    </section>
  );
}
