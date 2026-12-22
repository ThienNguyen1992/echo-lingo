import { WEAKNESS_NAMES_VI } from '@echo-lingo/contracts';
import type { ReportCorrection, WeaknessKey, WeaknessPracticeReport } from '@echo-lingo/contracts';

type Counted = Pick<ReportCorrection, 'type' | 'category'>;

/** How many corrections show this weak point; a session without any counts as 0. */
function countOf(key: WeaknessKey, corrections: readonly Counted[]): number {
  return corrections.filter((correction) =>
    key === 'pronunciation' ? correction.type === 'pronunciation' : correction.category === key,
  ).length;
}

/**
 * What the report of a weakness practice says about its focus (feature 014, FR-022): counted from
 * the corrections already in the report, without a new analysis. A weak point is `improved` when
 * this session has fewer of it than the learner's average over the `earlier` sessions; without
 * earlier sessions nothing is called improved.
 */
export function weaknessPracticeReport(
  focus: readonly WeaknessKey[],
  corrections: readonly Counted[],
  earlier: readonly { corrections: readonly Counted[] }[],
): WeaknessPracticeReport {
  const items = focus.map((key) => ({
    key,
    nameVi: WEAKNESS_NAMES_VI[key],
    count: countOf(key, corrections),
  }));
  const improved = items.filter(({ key, count }) => {
    const total = earlier.reduce((sum, session) => sum + countOf(key, session.corrections), 0);
    return count * earlier.length < total; // count < total / sessions, in whole numbers
  });
  return { items, improved: improved.map(({ key }) => key) };
}
