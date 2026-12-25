/** A picture the model looks at: the bytes and their type. */
export interface StoredPicture {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  bytes: Uint8Array;
}

/**
 * A role-specific port (constitution Principle III): where the bytes of the pictures of a
 * conversation wait between turns (research R6). Memory only, never a file or a database: an
 * uploaded photo is kept nowhere else (SD-15). At most 3 pictures per session and a total byte
 * limit; the oldest leaves first; every entry expires after the time limit (FR-026); nothing
 * survives the end of the session or a restart.
 */
export abstract class PictureMemory {
  /** Keeps a picture; false when it is bigger than the whole memory and was not kept. */
  abstract put(sessionId: string, imageId: string, picture: StoredPicture): boolean;
  /** The picture, or undefined when it never was there, left, or expired. */
  abstract get(sessionId: string, imageId: string): StoredPicture | undefined;
  /** Forgets every picture of a session (it ended). */
  abstract forgetSession(sessionId: string): void;
  /** Forgets what expired; returns how many left. */
  abstract sweep(): number;
}
