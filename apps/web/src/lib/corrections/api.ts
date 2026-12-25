import { MistakeList, Me } from '@echo-lingo/contracts';
import type { CorrectionMode } from '@echo-lingo/contracts';
import { z } from 'zod';

import { apiAuthed, apiPatch } from '@/lib/api-client';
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

/** T043 (feature 012, FR-020, FR-021): the calls of the saved mistakes of a session. */

/** Every mistake of the learner's session, in every mode, in message order. */
export function getSessionMistakes(sessionId: string): Promise<MistakeList> {
  return apiAuthed(`/api/sessions/${sessionId}/mistakes`, MistakeList);
}

/** "This is not a mistake": the answer has no body (204), also when it was already dismissed. */
export async function dismissMistake(sessionId: string, mistakeId: string): Promise<void> {
  await apiAuthed(`/api/sessions/${sessionId}/mistakes/${mistakeId}/dismiss`, z.undefined(), {
    method: 'POST',
  });
}

/** Query key of the mistakes of one session (the History list and the cards share it). */
export const sessionMistakesKey = (sessionId: string) => ['session-mistakes', sessionId] as const;
