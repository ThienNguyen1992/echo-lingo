import { WeaknessProfile } from '@echo-lingo/contracts';

import { apiAuthed } from '@/lib/api-client';

export type { Weakness, WeaknessProfile } from '@echo-lingo/contracts';

export const weaknessesKey = ['weaknesses'] as const;

/** `GET /api/weaknesses`: the list or the empty state; never calls a model (FR-010). */
export function getWeaknesses(): Promise<WeaknessProfile> {
  return apiAuthed('/api/weaknesses', WeaknessProfile);
}
