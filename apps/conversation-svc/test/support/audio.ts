import { USER_ID_HEADER } from '@echo-lingo/contracts';

/**
 * `POST /sessions/:id/turns/audio` as the gateway calls it. `recording` is what the fake speech
 * client reads as the audio (`say:<text>`, `silence`, `fail`, …); `voice: false` asks for text only.
 */
export function postAudioTurn(
  baseUrl: string,
  userId: string,
  sessionId: string,
  recording: string | Uint8Array,
  options: { mime?: string; voice?: boolean; signal?: AbortSignal } = {},
): Promise<Response> {
  const form = new FormData();
  form.append(
    'audio',
    new Blob([Buffer.from(recording)], { type: options.mime ?? 'audio/webm' }),
    'recording',
  );
  if (options.voice !== undefined) form.append('voice', String(options.voice));
  return fetch(`${baseUrl}/sessions/${sessionId}/turns/audio`, {
    method: 'POST',
    headers: { [USER_ID_HEADER]: userId },
    body: form,
    signal: options.signal,
  });
}
