import {
  CLIENT_EVENTS,
  ClientPayloads,
  ERROR_CODES,
  IMAGE_ERROR_CODES,
  IMAGE_LIMITS,
  ImageUploadMime,
} from '@echo-lingo/contracts';

/** A photo that passed the checks, ready to be sent on to conversation-svc. */
export interface ImageTurn {
  sessionId: string;
  image: Uint8Array;
  mime: string;
  text?: string;
  voice?: boolean;
}

export type ImageTurnCheck =
  { ok: true; turn: ImageTurn } | { ok: false; code: string; message: string; sessionId?: string };

const bytesOf = (value: unknown): Uint8Array | undefined => {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  // socket.io hands binary to Node as a Buffer (a Uint8Array); some clients send a view.
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return undefined;
};

/**
 * Checks an `image:upload` message before anything is sent upstream (contracts/rest-and-events.md §5):
 * a session id, a photo of 1 byte to 5 MB, one of the three types, a caption of at most 1,000
 * characters. A refusal says what is wrong so the page can tell the learner in Vietnamese; the type
 * is only the browser's word here, the service reads the real one from the bytes (FR-025).
 */
export function checkImageTurn(body: unknown): ImageTurnCheck {
  const fields = (body ?? {}) as { image?: unknown; mime?: unknown };
  const image = bytesOf(fields.image);
  const rest = ClientPayloads[CLIENT_EVENTS.IMAGE_UPLOAD]
    .omit({ image: true, mime: true })
    .safeParse(body);
  if (!rest.success) {
    return { ok: false, code: ERROR_CODES.VALIDATION_FAILED, message: 'Bad request' };
  }
  const { sessionId, text, voice } = rest.data;
  if (!image || image.byteLength === 0) {
    return {
      ok: false,
      code: IMAGE_ERROR_CODES.IMAGE_UNREADABLE,
      message: 'The photo is empty',
      sessionId,
    };
  }
  if (image.byteLength > IMAGE_LIMITS.UPLOAD_MAX_BYTES) {
    return {
      ok: false,
      code: IMAGE_ERROR_CODES.IMAGE_TOO_LARGE,
      message: 'The photo is too large',
      sessionId,
    };
  }
  const mime = ImageUploadMime.safeParse(fields.mime);
  if (!mime.success) {
    return {
      ok: false,
      code: IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED,
      message: 'Only jpg, png and webp photos',
      sessionId,
    };
  }
  return { ok: true, turn: { sessionId, image, mime: mime.data, text, voice } };
}

/** The multipart body conversation-svc expects: `image`, and the optional `text` and `voice`. */
export function imageForm({ image, mime, text, voice }: ImageTurn): FormData {
  const form = new FormData();
  form.append('image', new Blob([Buffer.from(image)], { type: mime }), 'photo');
  if (text !== undefined) form.append('text', text);
  if (voice !== undefined) form.append('voice', String(voice));
  return form;
}
