import { WordSpeaker } from '@/components/topics/word-speaker';
import { REPORT_COPY } from '@/lib/report/copy';
import type { GoodPhrase } from '@/lib/report/report-api';

/** Natural phrases the partner used, each with its meaning and a listen button (FR-009). Plain text only. */
export function ReportGoodPhrases({ items }: { items: readonly GoodPhrase[] }) {
  return (
    <section aria-labelledby="report-good-phrases-title" className="flex flex-col gap-3">
      <h2 id="report-good-phrases-title" className="text-xl font-semibold">
        {REPORT_COPY.goodPhrasesHeading}
      </h2>
      {items.length === 0 ? (
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          {REPORT_COPY.goodPhrasesEmpty}
        </p>
      ) : (
        <ul data-testid="report-good-phrases" className="flex flex-col gap-3">
          {items.map((item) => (
            <li
              key={item.phrase}
              data-testid="report-good-phrase"
              className="rounded-xl border bg-card p-4 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span lang="en" className="text-base font-semibold break-words">
                  {item.phrase}
                </span>
                <WordSpeaker
                  word={item.phrase}
                  label={`${REPORT_COPY.listenPhrase} ${item.phrase}`}
                />
              </div>
              <p lang="vi" className="mt-1 break-words text-muted-foreground">
                {item.meaningVi}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
