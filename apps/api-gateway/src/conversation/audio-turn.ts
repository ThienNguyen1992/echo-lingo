import {
  AUDIO_MAX_BYTES,
  CLIENT_EVENTS,
  CONVERSATION_ERROR_CODES,
  ClientPayloads,
  ERROR_CODES,
  isAllowedAudioMime,
} from '@echo-lingo/contracts';

/** A spoken turn that passed the checks, ready to be sent on to conversation-svc. */
export interface AudioTurn {
  sessionId: string;
  audio: Uint8Array;
  mime: string;
  voice?: boolean;
}

export type AudioTurnCheck =
  { ok: true; turn: AudioTurn } | { ok: false; code: string; message: string; sessionId?: string };

const bytesOf = (value: unknown): Uint8Array | undefined => {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  // socket.io hands binary to Node as a Buffer (a Uint8Array); some clients send a view.
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return undefined;
};

/**
 * Checks a `turn:audio` message before anything is sent upstream (contracts/voice-api.md): it
 * carries a recording of 1 byte to 10 MB with an allowed MIME type, for a session. Failures say
 * what is wrong, so the browser can tell the learner: too large, not a supported recording, or a
 * malformed message.
 */
export function checkAudioTurn(body: unknown): AudioTurnCheck {
  const fields = (body ?? {}) as { audio?: unknown; mime?: unknown };
  const audio = bytesOf(fields.audio);
  const rest = ClientPayloads[CLIENT_EVENTS.TURN_AUDIO]
    .omit({ audio: true, mime: true })
    .safeParse(body);
  if (!rest.success) {
    return { ok: false, code: ERROR_CODES.VALIDATION_FAILED, message: 'Bad request' };
  }
  const { sessionId, voice } = rest.data;
  if (!audio || audio.byteLength === 0) {
    return {
      ok: false,
      code: CONVERSATION_ERROR_CODES.AUDIO_INVALID,
      message: 'The recording is empty',
      sessionId,
    };
  }
  if (audio.byteLength > AUDIO_MAX_BYTES) {
    return {
      ok: false,
      code: CONVERSATION_ERROR_CODES.AUDIO_TOO_LARGE,
      message: 'The recording is too large',
      sessionId,
    };
  }
  if (typeof fields.mime !== 'string' || !isAllowedAudioMime(fields.mime)) {
    return {
      ok: false,
      code: CONVERSATION_ERROR_CODES.AUDIO_INVALID,
      message: 'This recording type is not supported',
      sessionId,
    };
  }
  return { ok: true, turn: { sessionId, audio, mime: fields.mime, voice } };
}

/** The multipart body conversation-svc expects: `audio` (the recording) and `voice`. */
export function audioForm({
  audio,
  mime,
  voice,
}: Pick<AudioTurn, 'audio' | 'mime' | 'voice'>): FormData {
  const form = new FormData();
  form.append('audio', new Blob([Buffer.from(audio)], { type: mime }), 'recording');
  if (voice !== undefined) form.append('voice', String(voice));
  return form;
}
