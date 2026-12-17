import { Injectable, Logger } from '@nestjs/common';

import type { LlmPicture } from '../llm/llm-provider';

import { ImageFinder } from './image-finder';
import { PictureMemory } from './picture-memory';

/** A stock picture the model should look at: the id it was saved under, its address and its subject. */
export interface PictureToLoad {
  id: string;
  url: string;
  subject: string | null;
}

/** The bytes that could be had, and whether every picture was among them. */
export interface LoadedPictures {
  pictures: LlmPicture[];
  /** False when a picture could not be had: the model must not describe what it cannot see (FR-021). */
  complete: boolean;
}

/**
 * Gets the bytes of the pictures the partner looks at (research R5): from the memory of the
 * conversation when they are there, else from media-svc, the only service that downloads a photo
 * (Principle I). A picture that cannot be had is left out, never an error: the page still shows it.
 */
@Injectable()
export class PictureLoader {
  private readonly logger = new Logger(PictureLoader.name);

  constructor(
    private readonly finder: ImageFinder,
    private readonly memory: PictureMemory,
  ) {}

  async load(
    sessionId: string,
    items: readonly PictureToLoad[],
    signal?: AbortSignal,
  ): Promise<LoadedPictures> {
    const loaded = await Promise.all(items.map((item) => this.one(sessionId, item, signal)));
    const pictures = loaded.flatMap((picture, index) =>
      picture ? [labelled(picture, index, items.length, items[index]?.subject ?? null)] : [],
    );
    return { pictures, complete: pictures.length === items.length };
  }

  private async one(sessionId: string, item: PictureToLoad, signal?: AbortSignal) {
    const kept = this.memory.get(sessionId, item.id);
    if (kept) return kept;
    try {
      const content = await this.finder.content(item.url, signal);
      if (content.status !== 'ok') return undefined;
      const picture = { mime: content.mime, bytes: content.data };
      this.memory.put(sessionId, item.id, picture);
      return picture;
    } catch {
      // The log never holds the address (FR-029).
      this.logger.warn('a picture could not be fetched for the model');
      return undefined;
    }
  }
}

function labelled(
  picture: { mime: LlmPicture['mime']; bytes: Uint8Array },
  index: number,
  total: number,
  subject: string | null,
): LlmPicture {
  const about = subject ? `, subject: ${subject}` : '';
  return {
    label: `Picture ${index + 1} of ${total}, stock photo${about}`,
    mime: picture.mime,
    data: picture.bytes,
  };
}
