export type ReportMistakeType = 'grammar' | 'wording' | 'pronunciation';
export type CorrectionFilter = 'all' | ReportMistakeType;

export interface CorrectionSummaryItem {
  original: string;
  corrected: string;
  explanationVi: string;
  type: ReportMistakeType;
}

export const CORRECTION_FILTER_OPTIONS: readonly CorrectionFilter[] = [
  'all',
  'grammar',
  'wording',
  'pronunciation',
];

/** Pure filter helper for report corrections (FB-18). */
export function filterCorrections<T extends Pick<CorrectionSummaryItem, 'type'>>(
  items: readonly T[],
  filter: CorrectionFilter,
): T[] {
  if (filter === 'all') return [...items];
  return items.filter((item) => item.type === filter);
}

/** Counts total and per-type corrections for filter pill badges. */
export function countCorrectionsByType<T extends Pick<CorrectionSummaryItem, 'type'>>(
  items: readonly T[],
): Record<CorrectionFilter, number> {
  const counts: Record<CorrectionFilter, number> = {
    all: items.length,
    grammar: 0,
    wording: 0,
    pronunciation: 0,
  };
  for (const item of items) {
    counts[item.type] += 1;
  }
  return counts;
}
