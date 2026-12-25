import { authedFetch } from '@/lib/voice/authed-fetch';

/**
 * T094: the learner's own recording of a spoken message (FR-023). Resolves with the sound's
 * address (revoke it when done), or null when there is nothing to play: expired, deleted or never
 * kept (404), or the call failed. The caller then hides the play control.
 */
export async function fetchOwnRecording(
  sessionId: string,
  messageId: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const res = await authedFetch(`/api/sessions/${sessionId}/messages/${messageId}/audio`, {
      signal,
    });
    if (!res.ok) return null;
    return URL.createObjectURL(await res.blob());
  } catch {
    return null;
  }
}

/** "Delete all my recordings" (FR-025). True when the server confirmed (204). */
export async function deleteAllRecordings(): Promise<boolean> {
  try {
    const res = await authedFetch('/api/recordings', { method: 'DELETE' });
    return res.status === 204;
  } catch {
    return false;
  }
}
