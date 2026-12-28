import { Celebration } from '@/components/celebration';
import { TipCard } from '@/components/pronunciation/tip-card';
import type { AssessmentResult, PracticeCategory } from '@/lib/pronunciation/api';
import { ENCOURAGEMENT } from '@/lib/pronunciation/labels';

interface HintsPanelProps {
  result: Pick<AssessmentResult, 'quality' | 'words' | 'hints'>;
  categories: PracticeCategory[];
  words: string[];
}

/** True when every word was heard and clean: nothing to fix. */
function allClear(result: Pick<AssessmentResult, 'words'>): boolean {
  return result.words.length > 0 && result.words.every((word) => word.rating === 'good');
}

/**
 * T050 (FR-003, FR-007): one tip card per detected problem group, most serious first; an attempt
 * with every word clean gets encouragement instead. A recording that could not be scored has none.
 */
export function HintsPanel({ result, categories, words }: HintsPanelProps) {
  if (result.quality === 'unusable') return null;
  const cards = result.hints.flatMap((hint) => {
    const category = categories.find((c) => c.id === hint.group);
    return category ? [{ hint, category }] : [];
  });
  if (cards.length === 0) {
    return allClear(result) ? (
      <p
        role="status"
        className="rise-in flex items-center gap-4 rounded-xl border border-emerald-600 bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
      >
        <Celebration />
        {ENCOURAGEMENT}
      </p>
    ) : null;
  }
  return (
    <section aria-label="Gợi ý sửa lỗi" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Cách sửa</h2>
      <ul className="rise-in-list flex flex-col gap-3">
        {cards.map(({ hint, category }) => (
          <TipCard key={hint.group} hint={hint} category={category} words={words} />
        ))}
      </ul>
    </section>
  );
}
