import { PracticePreview, SessionDetail, WeaknessProfile } from '@echo-lingo/contracts';

import { apiAuthed } from '@/lib/api-client';
import { currentSessionLength } from '@/lib/mc/session-length';
import { markOpenerToSpeak } from '@/lib/voice/replay';

export type { PracticePreview, Weakness, WeaknessProfile } from '@echo-lingo/contracts';

export const weaknessesKey = ['weaknesses'] as const;
export const practicePreviewKey = ['weaknesses', 'practice-preview'] as const;

/** `GET /api/weaknesses`: the list or the empty state; never calls a model (FR-010). */
export function getWeaknesses(): Promise<WeaknessProfile> {
  return apiAuthed('/api/weaknesses', WeaknessProfile);
}

/** `GET /api/weaknesses/practice/preview`: what a practice would train; creates nothing (FR-013). */
export function getPracticePreview(): Promise<PracticePreview> {
  return apiAuthed('/api/weaknesses/practice/preview', PracticePreview);
}

/**
 * `POST /api/weaknesses/practice`: makes the topic and the session. It can take as long as a topic
 * generation; a repeat within a minute answers with the same session (FR-019).
 */
export async function startPractice(): Promise<SessionDetail> {
  const session = await apiAuthed('/api/weaknesses/practice', SessionDetail, {
    method: 'POST',
    body: JSON.stringify({ lengthMin: currentSessionLength() }),
    headers: { 'content-type': 'application/json' },
  });
  markOpenerToSpeak(session.id);
  return session;
}
