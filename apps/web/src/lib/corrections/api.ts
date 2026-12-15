import { Me } from '@echo-lingo/contracts';
import type { CorrectionMode } from '@echo-lingo/contracts';

import { apiPatch } from '@/lib/api-client';
import { sessionUpdated } from '@/lib/auth-store';

/**
 * T018 (FR-002, FR-004): saves the correction mode in the profile (`PATCH /api/users/me`, the same
 * call as the other preferences) and updates the signed-in learner everywhere on this page. The
 * conversation service reads the mode at the start of each turn, so the next turn uses it.
 */
export async function updateCorrectionMode(correctionMode: CorrectionMode): Promise<Me> {
  const user = await apiPatch('/api/users/me', { correctionMode }, Me);
  sessionUpdated({ user });
  return user;
}
