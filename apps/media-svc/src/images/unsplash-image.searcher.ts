import { IMAGE_LIMITS } from '@echo-lingo/contracts';
import type { ImageCandidate } from '@echo-lingo/contracts';
import type { HttpClient } from '@echo-lingo/nest-common';

import { cleanText, filterCandidates } from './filter-candidates';
import { ImageSearcher } from './image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from './image-searcher';
import { getFromProvider, text, whole } from './provider-http';

const API = 'https://api.unsplash.com/search/photos';
/** Unsplash asks for these on every link back to it (research R2). */
const REFERRAL = { utm_source: 'echolingo', utm_medium: 'referral' } as const;

export interface UnsplashOptions {
  accessKey: string;
  /** Deadline of the call, in ms. */
  timeoutMs: number;
}

interface UnsplashPhoto {
  id?: unknown;
  width?: unknown;
  height?: unknown;
  alt_description?: unknown;
  description?: unknown;
  urls?: { regular?: unknown; small?: unknown };
  user?: { name?: unknown; links?: { html?: unknown } };
  links?: { html?: unknown; download_location?: unknown };
}
interface UnsplashResponse {
  results?: UnsplashPhoto[];
}

/** A link of the service with the referral parameters; anything that is not an address stays empty. */
function withReferral(link: unknown): string {
  try {
    const url = new URL(text(link));
    for (const [name, value] of Object.entries(REFERRAL)) url.searchParams.set(name, value);
    return url.toString();
  } catch {
    return '';
  }
}

/** The one place that knows Unsplash's field names (research R2); filtering is done after it. */
export function toUnsplashCandidate(photo: UnsplashPhoto): unknown {
  const download = text(photo.links?.download_location);
  return {
    provider: 'unsplash',
    imageId: text(photo.id),
    url: text(photo.urls?.regular),
    thumbUrl: text(photo.urls?.small),
    width: whole(photo.width),
    height: whole(photo.height),
    alt: cleanText(photo.alt_description || photo.description, IMAGE_LIMITS.ALT_MAX),
    photographer: cleanText(photo.user?.name, IMAGE_LIMITS.PHOTOGRAPHER_MAX),
    photographerUrl: withReferral(photo.user?.links?.html),
    pageUrl: withReferral(photo.links?.html),
    ...(download === '' ? {} : { reportUrl: download }),
  } satisfies Partial<Record<keyof ImageCandidate, unknown>>;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): `ImageSearcher` on the
 * Unsplash search (research R2): landscape, the strictest content filter, ten photos. Only the
 * subject words and the key leave the system (FR-035). 403 and 429 mean the hour's allowance is
 * used up.
 */
export class UnsplashImageSearcher extends ImageSearcher {
  constructor(
    private readonly http: HttpClient,
    private readonly options: UnsplashOptions,
  ) {
    super();
  }

  async search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    const url = new URL(API);
    url.searchParams.set('query', subject);
    url.searchParams.set('per_page', String(IMAGE_LIMITS.MAX_CANDIDATES));
    url.searchParams.set('orientation', 'landscape');
    url.searchParams.set('content_filter', 'high');
    const body = await getFromProvider<UnsplashResponse>(this.http, {
      url,
      authorization: `Client-ID ${this.options.accessKey}`,
      timeoutMs: this.options.timeoutMs,
      signal: context.signal,
      quotaStatuses: [403, 429],
    });
    const raw = Array.isArray(body.results) ? body.results.map(toUnsplashCandidate) : [];
    return { candidates: filterCandidates(raw), source: 'api' };
  }
}
