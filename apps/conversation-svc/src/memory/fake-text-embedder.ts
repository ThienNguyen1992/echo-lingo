import { createHash } from 'node:crypto';

import { EMBEDDING_DIMENSIONS, TextEmbedder } from './text-embedder';

/** Vectors without a model, like speech-svc's fake: texts that share words get closer vectors. */
export class FakeTextEmbedder extends TextEmbedder {
  /** Set to make the next calls answer null, as when speech-svc is down. */
  failing = false;

  embed(texts: string[]): Promise<number[][] | null> {
    return Promise.resolve(this.failing ? null : texts.map(vectorOf));
  }
}

function vectorOf(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [text]) {
    const slot = createHash('sha256').update(word).digest().readUInt32BE() % EMBEDDING_DIMENSIONS;
    vector[slot] = (vector[slot] ?? 0) + 1;
  }
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
}
