import { IMAGE_LIMITS } from '@echo-lingo/contracts';
import type { HttpClient } from '@echo-lingo/nest-common';

import { cleanText, filterCandidates } from './filter-candidates';
import { ImageSearcher } from './image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from './image-searcher';
import { getFromProvider, text, whole } from './provider-http';

const API = 'https://api.pexels.com/v1/search';

export interface PexelsOptions {
  apiKey: string;
  /** Deadline of the call, in ms. */
  timeoutMs: number;
}

interface PexelsPhoto {
  id?: unknown;
  width?: unknown;
  height?: unknown;
  url?: unknown;
  photographer?: unknown;
  photographer_url?: unknown;
  alt?: unknown;
  src?: { large?: unknown; medium?: unknown };
}
interface PexelsResponse {
  photos?: PexelsPhoto[];
}

/** The one place that knows Pexels's field names (research R2); filtering is done after it. */
export function toPexelsCandidate(photo: PexelsPhoto): unknown {
  return {
    provider: 'pexels',
    // Pexels's ids are numbers; the contract keeps every id as text.
    imageId: typeof photo.id === 'number' ? String(photo.id) : text(photo.id),
    url: text(photo.src?.large),
    thumbUrl: text(photo.src?.medium),
    width: whole(photo.width),
    height: whole(photo.height),
    alt: cleanText(photo.alt, IMAGE_LIMITS.ALT_MAX),
    photographer: cleanText(photo.photographer, IMAGE_LIMITS.PHOTOGRAPHER_MAX),
    photographerUrl: text(photo.photographer_url),
    pageUrl: text(photo.url),
  };
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): `ImageSearcher` on the
 * Pexels search, the second service (research R2). It has no safe-content setting, which is why it
 * is only the fallback and the same filters apply. It asks for no use report. 429 means the
 * allowance is used up.
 */
export class PexelsImageSearcher extends ImageSearcher {
  constructor(
    private readonly http: HttpClient,
    private readonly options: PexelsOptions,
  ) {
    super();
  }

  async search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    const url = new URL(API);
    url.searchParams.set('query', subject);
    url.searchParams.set('per_page', String(IMAGE_LIMITS.MAX_CANDIDATES));
    url.searchParams.set('orientation', 'landscape');
    url.searchParams.set('size', 'medium');
    const body = await getFromProvider<PexelsResponse>(this.http, {
      url,
      authorization: this.options.apiKey,
      timeoutMs: this.options.timeoutMs,
      signal: context.signal,
      quotaStatuses: [429],
    });
    const raw = Array.isArray(body.photos) ? body.photos.map(toPexelsCandidate) : [];
    return { candidates: filterCandidates(raw), source: 'api' };
  }
}
