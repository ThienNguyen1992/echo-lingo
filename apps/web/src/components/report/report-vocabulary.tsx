'use client';

import { WordSpeaker } from '@/components/topics/word-speaker';
import { REPORT_COPY } from '@/lib/report/copy';
import type { ReportVocabulary as ReportVocabularyItem } from '@/lib/report/report-api';

/** New vocabulary list from the report, with project voice playback; plain text only (FB-19). */
export function ReportVocabulary({ items }: { items: readonly ReportVocabularyItem[] }) {
  return (
    <section aria-labelledby="report-vocabulary-title" className="flex flex-col gap-3">
      <h2 id="report-vocabulary-title" className="text-xl font-semibold">
        {REPORT_COPY.vocabularyHeading}
      </h2>
      {items.length === 0 ? (
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          {REPORT_COPY.vocabularyEmpty}
        </p>
      ) : (
        <ul data-testid="report-vocabulary-list" className="flex flex-col gap-3">
          {items.map((item, index) => (
            <li
              key={`${index}-${item.phrase}`}
              data-testid="report-vocabulary-item"
              className="rounded-xl border bg-card p-4 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span lang="en" className="text-base font-semibold break-words">
                  {item.phrase}
                </span>
                <WordSpeaker word={item.phrase} />
              </div>
              <p lang="vi" className="mt-1 text-muted-foreground break-words">
                <span className="font-medium text-foreground">{REPORT_COPY.meaningLabel}: </span>
                {item.meaningVi}
              </p>
              <p lang="en" className="mt-1 text-muted-foreground break-words">
                <span className="font-medium text-foreground">{REPORT_COPY.exampleLabel}: </span>
                {item.example}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
