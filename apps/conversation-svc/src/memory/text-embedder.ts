/** Length of a vector (data-model.md `Memory.embedding`, made by speech-svc). */
export const EMBEDDING_DIMENSIONS = 384;

export interface EmbedOptions {
  /** All of the caller's time for this call: there is no second try. */
  timeoutMs: number;
  signal?: AbortSignal;
}

/** Port: turns text into vectors whose closeness means closeness in meaning. */
export abstract class TextEmbedder {
  /** One vector per text (1 to 32 texts), same order; null when they cannot be made now. */
  abstract embed(texts: string[], options: EmbedOptions): Promise<number[][] | null>;
}
