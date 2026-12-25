/**
 * What the group cards need from the progress answer: the latest overall score of each group the
 * learner has tried. No imports, so `node --test` can load it. Anything unexpected gives "no
 * scores" (spec: a failing progress read never breaks the page).
 */
export type LatestScores = Record<string, number>;

export function latestScores(progress: unknown): LatestScores {
  const groups = (progress as { groups?: unknown } | null)?.groups;
  if (!Array.isArray(groups)) return {};
  const scores: LatestScores = {};
  for (const group of groups) {
    const { category, overall } = (group ?? {}) as { category?: unknown; overall?: unknown };
    if (typeof category === 'string' && typeof overall === 'number' && Number.isFinite(overall)) {
      scores[category] = Math.round(overall);
    }
  }
  return scores;
}
