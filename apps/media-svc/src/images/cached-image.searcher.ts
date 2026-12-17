import { IMAGE_LIMITS, ImageCandidate } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import { z } from 'zod';

import type { MediaStore } from '../store/media-store';

import type { ImageBudget } from './image-budget';
import { ImageSearcher } from './image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from './image-searcher';
import { normaliseSubject } from './normalise-subject';

const CachedEntry = z.object({
  candidates: z.array(ImageCandidate).min(1).max(IMAGE_LIMITS.MAX_CANDIDATES),
});

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): reuses the photos found
 * for a subject for 24 hours (FR-030). The key is the normalised subject; the entry holds the
 * candidates, not the choice made for one learner, so "another picture" is served from it (FR-014).
 * It sits outside the fallback, so a cached subject is served whichever service answered first.
 * A failure or an empty result is never stored (FR-010). A cache that cannot be read or written is
 * skipped, never an error. The log holds counts only, never the subject (FR-035).
 */
export class CachedImageSearcher extends ImageSearcher {
  private readonly logger = new Logger(CachedImageSearcher.name);

  constructor(
    private readonly inner: ImageSearcher,
    private readonly store: MediaStore,
    private readonly budget: ImageBudget,
    private readonly ttlSec: number,
  ) {
    super();
  }

  async search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    const key = `img:search:${normaliseSubject(subject)}`;
    const hit = await this.read(key);
    if (hit) {
      await this.budget.recordHit().catch(() => undefined);
      return { candidates: hit, source: 'cache' };
    }
    const outcome = await this.inner.search(subject, context);
    if (outcome.candidates.length > 0) await this.write(key, outcome.candidates);
    return outcome;
  }

  private async read(key: string): Promise<ImageCandidate[] | null> {
    try {
      const parsed = CachedEntry.safeParse(await this.store.getJson(key));
      return parsed.success ? parsed.data.candidates : null;
    } catch {
      this.logger.warn('photo cache could not be read');
      return null;
    }
  }

  private async write(key: string, candidates: ImageCandidate[]): Promise<void> {
    try {
      await this.store.setJson(key, { candidates, foundAt: new Date().toISOString() }, this.ttlSec);
    } catch {
      this.logger.warn('photo cache could not be written');
    }
  }
}
