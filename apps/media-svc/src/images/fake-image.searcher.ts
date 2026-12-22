import type { ImageCandidate, ImageProvider } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { ImageQuotaExhausted, ImageSearcher, ImageUnavailable } from './image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from './image-searcher';
import { normaliseSubject } from './normalise-subject';

/** Word of the subject that makes the fake find nothing / fail (for tests and local runs). */
export const FAKE_NOTHING = 'nothing';
export const FAKE_QUOTA = 'quota';
export const FAKE_DOWN = 'unavailable';

/** How many photos the fake has for every subject (so "another picture" can be tried). */
export const FAKE_PHOTOS_PER_SUBJECT = 4;

const NAMES = ['Lan Pham', 'Minh Tran', 'Hoa Nguyen', 'Duc Le'] as const;

function slugOf(subject: string): string {
  const slug = normaliseSubject(subject)
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
    .slice(0, 40);
  return slug === '' ? 'photo' : slug;
}

/** The photo number `n` (1-based) of a subject on a service, with the shape the real adapters give. */
export function fakeCandidate(provider: ImageProvider, subject: string, n: number): ImageCandidate {
  const slug = slugOf(subject);
  const photographer = NAMES[(n - 1) % NAMES.length] ?? 'Lan Pham';
  const handle = photographer.toLowerCase().replace(' ', '');
  const alt = `A photo of ${normaliseSubject(subject)} (number ${n})`.slice(0, 200);
  if (provider === 'unsplash') {
    const imageId = `${slug}-${n}`;
    return {
      provider,
      imageId,
      url: `https://images.unsplash.com/fake-${imageId}?w=1080`,
      thumbUrl: `https://images.unsplash.com/fake-${imageId}?w=400`,
      width: 4000,
      height: 2667,
      alt,
      photographer,
      photographerUrl: `https://unsplash.com/@${handle}?utm_source=echolingo&utm_medium=referral`,
      pageUrl: `https://unsplash.com/photos/${imageId}?utm_source=echolingo&utm_medium=referral`,
      reportUrl: `https://api.unsplash.com/photos/${imageId}/download`,
    };
  }
  // The photo service has numeric ids: a different subject must give different ones.
  const hash = [...slug].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 1_000_000, 0);
  const numeric = 9_000_000 + hash * 10 + n;
  return {
    provider,
    imageId: String(numeric),
    url: `https://images.pexels.com/photos/${numeric}/pexels-photo-${numeric}.jpeg?w=940`,
    thumbUrl: `https://images.pexels.com/photos/${numeric}/pexels-photo-${numeric}.jpeg?h=350`,
    width: 3000,
    height: 2000,
    alt,
    photographer,
    photographerUrl: `https://www.pexels.com/@${handle}`,
    pageUrl: `https://www.pexels.com/photo/${numeric}/`,
  };
}

export interface FakeImageOptions {
  provider?: ImageProvider;
  /** Make every search fail as an unreachable service does (`FAKE_IMAGE_FAIL_FIRST=1` in a local run). */
  failing?: boolean;
}

/**
 * Fake of a photo service (constitution Principle III): four fixed photos for any subject, an empty
 * answer for "nothing", scripted failures for "quota" and "unavailable". Used by the tests, by CI
 * and by a local run without keys. Counts its calls so tests can prove that a cached subject made
 * no second search.
 */
@Injectable()
export class FakeImageSearcher extends ImageSearcher {
  calls = 0;
  readonly subjects: string[] = [];
  failing: boolean;
  private readonly provider: ImageProvider;

  constructor(options: FakeImageOptions = {}) {
    super();
    this.provider = options.provider ?? 'unsplash';
    this.failing = options.failing ?? false;
  }

  async search(subject: string, _context: ImageSearchContext): Promise<ImageSearchOutcome> {
    this.calls += 1;
    this.subjects.push(subject);
    if (this.failing) throw new ImageUnavailable();
    const words = normaliseSubject(subject).split(' ');
    if (words.includes(FAKE_QUOTA)) throw new ImageQuotaExhausted();
    if (words.includes(FAKE_DOWN)) throw new ImageUnavailable();
    if (words.includes(FAKE_NOTHING)) return { candidates: [], source: 'api' };
    const candidates = Array.from({ length: FAKE_PHOTOS_PER_SUBJECT }, (_unused, index) =>
      fakeCandidate(this.provider, subject, index + 1),
    );
    return { candidates, source: 'api' };
  }
}
