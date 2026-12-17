import { VideoCandidate } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import { z } from 'zod';

import type { MediaStore } from '../store/media-store';

import { normaliseTopic } from './normalise-topic';
import type { SearchBudget } from './search-budget';
import { VideoSearcher } from './video-searcher';
import type { VideoSearchContext, VideoSearchOutcome } from './video-searcher';

const CachedEntry = z.object({ candidates: z.array(VideoCandidate).min(1).max(10) });

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): reuses the candidates of
 * a topic for 24 hours (FR-014). The key is the normalised topic; the entry holds the
 * candidates, not the cards of one level, so every level is served from it (FR-015). A failure
 * or an empty result is never stored (FR-013). A cache that cannot be read or written is
 * skipped, never an error. The log holds counts only, never the topic (FR-029).
 */
export class CachedVideoSearcher extends VideoSearcher {
  private readonly logger = new Logger(CachedVideoSearcher.name);

  constructor(
    private readonly inner: VideoSearcher,
    private readonly store: MediaStore,
    private readonly budget: SearchBudget,
    private readonly ttlSec: number,
  ) {
    super();
  }

  async search(topic: string, context: VideoSearchContext): Promise<VideoSearchOutcome> {
    const key = `media:videos:${normaliseTopic(topic)}`;
    const hit = await this.read(key);
    if (hit) {
      await this.budget.recordHit().catch(() => undefined);
      return { candidates: hit, source: 'cache' };
    }
    const outcome = await this.inner.search(topic, context);
    if (outcome.candidates.length > 0) await this.write(key, outcome.candidates);
    return outcome;
  }

  private async read(key: string): Promise<VideoCandidate[] | null> {
    try {
      const parsed = CachedEntry.safeParse(await this.store.getJson(key));
      return parsed.success ? parsed.data.candidates : null;
    } catch {
      this.logger.warn('video cache could not be read');
      return null;
    }
  }

  private async write(key: string, candidates: VideoCandidate[]): Promise<void> {
    try {
      await this.store.setJson(key, { candidates, foundAt: new Date().toISOString() }, this.ttlSec);
    } catch {
      this.logger.warn('video cache could not be written');
    }
  }
}
