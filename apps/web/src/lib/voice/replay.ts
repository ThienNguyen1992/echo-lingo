import { ReplaySentence } from '@echo-lingo/contracts';

import { authedFetch } from '@/lib/voice/authed-fetch';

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
  const res = await authedFetch(`/api/sessions/${sessionId}/messages/${messageId}/speech`, {
    signal,
  });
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
