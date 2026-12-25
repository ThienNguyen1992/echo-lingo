import { randomUUID } from 'node:crypto';

import type { ImageCandidate, ImageThemeId } from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import type { LlmPicture } from '../llm/llm-provider';
import { MessageImageRepository, newStockImage } from '../persistence/message-image.repository';
import type { MessageImageRecord } from '../persistence/records';

import { ImageFinder } from './image-finder';
import { pickSubject } from './image-themes';
import type { RandomSource } from './image-themes';
import { PictureLoader } from './picture-loader';

/** Time the search and the download of the opening photo may take before the talk opens without one. */
export const OPENING_PICTURE_BUDGET_MS = 8_000;

/** The photo an Image talk opens with: the card id it will be saved under, and what the model looks at. */
export interface OpeningPicture {
  id: string;
  subject: string;
  photo: ImageCandidate;
  pictures: LlmPicture[];
}

/**
 * Research R9: picks one of the theme's English subjects, asks media-svc for photos and takes the first one
 * (a new conversation has seen none), then gets its bytes so the opener can look at it. When anything fails,
 * or the bytes cannot be had (the model must not speak about a picture it cannot see), the answer is `null`
 * and the talk opens without a picture, as 006's opener does when its model fails.
 *
 * Facade pattern (https://refactoring.guru/design-patterns/facade): theme selection, `ImageFinder`
 * search, byte loading and the saved card behind two calls for `OpenerWriter`.
 */
@Injectable()
export class OpeningPictureFinder {
  private readonly logger = new Logger(OpeningPictureFinder.name);

  constructor(
    private readonly finder: ImageFinder,
    private readonly loader: PictureLoader,
    private readonly cards: MessageImageRepository,
  ) {}

  async find(
    sessionId: string,
    userId: string,
    theme: ImageThemeId,
    random?: RandomSource,
  ): Promise<OpeningPicture | null> {
    const signal = AbortSignal.timeout(OPENING_PICTURE_BUDGET_MS);
    const subject = pickSubject(theme, random);
    try {
      const found = await this.finder.find(subject, userId, signal);
      const photo = found.status === 'ok' ? found.images[0] : undefined;
      if (!photo) return null;
      const id = randomUUID();
      const loaded = await this.loader.load(sessionId, [{ id, url: photo.url, subject }], signal);
      if (!loaded.complete) return null;
      return { id, subject, photo, pictures: loaded.pictures };
    } catch {
      // The log never holds the subject or an address (FR-029).
      this.logger.warn('the opening picture could not be found');
      return null;
    }
  }

  /** Saves the photo under the opener with the id its bytes were kept under, and tells Unsplash. */
  async save(messageId: string, opening: OpeningPicture): Promise<MessageImageRecord[]> {
    const saved = await this.cards.saveAll([newStockImage(messageId, 0, opening)]);
    const { reportUrl } = opening.photo;
    if (reportUrl) void this.finder.report(reportUrl).catch(() => undefined);
    return saved;
  }
}
