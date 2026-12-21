import type { SpeechRate, VoiceId } from '@echo-lingo/contracts';

import { authedFetch } from '@/lib/voice/authed-fetch';

const SAMPLE_TEXT: Record<VoiceId, string> = {
  af_heart: 'Hi, I am Heart. Let us practise English together.',
  am_michael: 'Hi, I am Michael. Let us practise English together.',
  bf_emma: 'Hello, I am Emma. Let us practise English together.',
  bm_george: 'Hello, I am George. Let us practise English together.',
};

/**
 * T078: the sample of a voice at the chosen speed, made by speech-svc through the gateway's
 * `/api/speech/tts`. Resolves with the sound's address (revoke it when done) or null when the
 * sample could not be made (the caller then falls back to the ready-made file). `text` says
 * something else instead of the sample sentence (feature 005: a target word of a topic).
 */
export async function fetchVoiceSample(
  voice: VoiceId,
  speed: SpeechRate,
  signal?: AbortSignal,
  text?: string,
): Promise<string | null> {
  try {
    const res = await authedFetch('/api/speech/tts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: text ?? SAMPLE_TEXT[voice], voice, speed }),
      signal,
    });
    if (!res.ok) return null;
    return URL.createObjectURL(await res.blob());
  } catch {
    return null;
  }
}
