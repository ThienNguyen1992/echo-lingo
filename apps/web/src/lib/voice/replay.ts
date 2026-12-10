import { ReplaySentence, REQUEST_ID_HEADER } from '@echo-lingo/contracts';

import { API_URL } from '@/lib/api-client';
import { authStore, refreshSession } from '@/lib/auth-store';

/** `sessionStorage` key: the conversation whose opener should be spoken when its screen opens. */
export const SPEAK_OPENER_KEY = 'echo.speakOpener';

/** Called right after a conversation is created: its opener is spoken on arrival. */
export function markOpenerToSpeak(sessionId: string): void {
  try {
    window.sessionStorage.setItem(SPEAK_OPENER_KEY, sessionId);
  } catch {
    // storage blocked: the opener is shown as text only
  }
}

/** True once per `markOpenerToSpeak`: a reload of the screen does not speak the opener again. */
export function takeOpenerToSpeak(sessionId: string): boolean {
  try {
    if (window.sessionStorage.getItem(SPEAK_OPENER_KEY) !== sessionId) return false;
    window.sessionStorage.removeItem(SPEAK_OPENER_KEY);
    return true;
  } catch {
    return false;
  }
}

async function open(sessionId: string, messageId: string, signal?: AbortSignal): Promise<Response> {
  const path = `${API_URL}/api/sessions/${sessionId}/messages/${messageId}/speech`;
  const call = () =>
    fetch(path, {
      headers: {
        authorization: `Bearer ${authStore.getSnapshot().accessToken ?? ''}`,
        [REQUEST_ID_HEADER]: crypto.randomUUID(),
      },
      signal,
    });
  if (!authStore.getSnapshot().accessToken) await refreshSession();
  const first = await call();
  if (first.status !== 401 || !(await refreshSession())) return first;
  return call();
}

/**
 * T054: speaks a partner message again (or speaks the opener of a new conversation). Reads the
 * NDJSON stream of the replay route and hands each sentence to `onSentence` as soon as its line
 * arrives, so the first sentence plays while the rest is still being made. Rejects when the
 * stream cannot be opened; a sentence without audio comes with `audioBase64: null`.
 */
export async function streamReplay(
  sessionId: string,
  messageId: string,
  onSentence: (sentence: ReplaySentence) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await open(sessionId, messageId, signal);
  if (!res.ok || !res.body) throw new Error(`replay failed (${res.status})`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const flush = (final: boolean) => {
    const lines = buffer.split('\n');
    buffer = final ? '' : (lines.pop() ?? '');
    for (const line of lines) {
      if (!line.trim()) continue;
      const parsed = ReplaySentence.safeParse(JSON.parse(line));
      if (parsed.success) onSentence(parsed.data);
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: !done });
    flush(done);
    if (done) return;
  }
}
