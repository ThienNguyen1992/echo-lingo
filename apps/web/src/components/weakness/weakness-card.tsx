import { WEAKNESS_COPY, sessionCountText } from '@/lib/weakness/copy';
import type { Weakness } from '@/lib/weakness/weakness-api';

const TREND_TEXT = {
  better: WEAKNESS_COPY.trendBetter,
  same: WEAKNESS_COPY.trendSame,
  worse: WEAKNESS_COPY.trendWorse,
} as const;

/** One weakness: its name, how often, the trend and the learner's own stored sentences. */
export function WeaknessCard({ weakness }: { weakness: Weakness }) {
  return (
    <li
      data-testid="weakness-item"
      className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{weakness.nameVi}</h3>
        <div className="flex gap-2 text-xs">
          <span
            data-testid="weakness-count"
            className="rounded-full bg-brand-soft px-2.5 py-1 font-medium text-brand-ink"
          >
            {sessionCountText(weakness.sessionCount, weakness.historySize)}
          </span>
          <span data-testid="weakness-trend" className="rounded-full border px-2.5 py-1">
            {TREND_TEXT[weakness.trend]}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium text-muted-foreground">{WEAKNESS_COPY.evidenceHeading}</p>
        <ul className="flex flex-col gap-2">
          {weakness.examples.map((example, index) => (
            <li key={index} className="rounded-xl bg-muted/50 p-3 text-sm">
              <p>
                <span className="text-muted-foreground">{WEAKNESS_COPY.saidLabel}: </span>
                {example.said}
              </p>
              <p>
                <span className="text-muted-foreground">{WEAKNESS_COPY.correctedLabel}: </span>
                {example.corrected}
              </p>
              <p className="mt-1 text-muted-foreground">{example.explanationVi}</p>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}
