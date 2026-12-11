/** A stored recording: the bytes and the MIME type it was sent with. */
export interface StoredRecording {
  data: Buffer;
  mime: string;
}

/**
 * Port for where the learner's own recordings are kept (Adapter pattern:
 * https://refactoring.guru/design-patterns/adapter). Keys are `<userId>/<sessionId>/<messageId>`,
 * so everything of one learner shares the prefix `<userId>/`. The bucket expires objects after 30
 * days (feature 001 lifecycle rule). Audio is never logged (FR-028).
 */
export abstract class RecordingStorage {
  abstract put(key: string, data: Uint8Array, mime: string): Promise<void>;
  /** The recording, or null when the object is gone (expired, deleted). */
  abstract get(key: string): Promise<StoredRecording | null>;
  /** Deletes every object under the prefix; resolves with how many were removed. */
  abstract deleteByPrefix(prefix: string): Promise<number>;
}

/** The storage key of the recording of a learner message. */
export const recordingKey = (userId: string, sessionId: string, messageId: string): string =>
  `${userId}/${sessionId}/${messageId}`;
