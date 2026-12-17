import type { ImageCandidate } from '@echo-lingo/contracts';

import { ImageFinder } from './image-finder';
import type { ImageContentOutcome, ImageFindOutcome } from './image-finder';

export interface ImageFindCall {
  subject: string;
  userId: string;
}

/** A 1×1 PNG, the same for every address. */
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
);

/** The photo number `n` (1-based) the fake gives for a subject; valid for `ImageCandidate`. */
export function fakeCandidate(subject: string, n: number): ImageCandidate {
  const slug =
    subject
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replaceAll(/^-|-$/g, '')
      .slice(0, 40) || 'photo';
  const imageId = `${slug}-${n}`;
  return {
    provider: 'unsplash',
    imageId,
    url: `https://images.unsplash.com/fake-${imageId}?w=1080`,
    thumbUrl: `https://images.unsplash.com/fake-${imageId}?w=400`,
    width: 4000,
    height: 2667,
    alt: `A photo of ${subject} (number ${n})`.slice(0, 200),
    photographer: 'Lan Pham',
    photographerUrl: 'https://unsplash.com/@lanpham?utm_source=echolingo&utm_medium=referral',
    pageUrl: `https://unsplash.com/photos/${imageId}?utm_source=echolingo&utm_medium=referral`,
    reportUrl: `https://api.unsplash.com/photos/${imageId}/download`,
  };
}

/**
 * Fake of media-svc for tests (constitution Principle III): four photos for any subject, or the
 * outcome the test set, and it remembers every call so a test can prove what was searched, for
 * whom, what was fetched and what was reported.
 */
export class FakeImageFinder extends ImageFinder {
  readonly calls: ImageFindCall[] = [];
  readonly fetched: string[] = [];
  readonly reported: string[] = [];
  /** How many photos each subject has. */
  photosPerSubject = 4;
  /** What the next searches answer; the default is `photosPerSubject` photos of the subject. */
  outcome?: ImageFindOutcome | ((call: ImageFindCall) => ImageFindOutcome);
  /** What the next fetches answer; the default is a tiny PNG. */
  contentOutcome: ImageContentOutcome = { status: 'ok', mime: 'image/png', data: TINY_PNG };
  /** Set to make the search throw, like a bug would. */
  failure?: Error;
  /** Set to make the search never answer, like a service that does not respond. */
  hang = false;

  async find(subject: string, userId: string): Promise<ImageFindOutcome> {
    const call = { subject, userId };
    this.calls.push(call);
    if (this.failure) throw this.failure;
    if (this.hang) await new Promise<never>(() => undefined);
    if (this.outcome) return typeof this.outcome === 'function' ? this.outcome(call) : this.outcome;
    return {
      status: 'ok',
      images: Array.from({ length: this.photosPerSubject }, (_unused, index) =>
        fakeCandidate(subject, index + 1),
      ),
    };
  }

  async content(url: string): Promise<ImageContentOutcome> {
    this.fetched.push(url);
    return this.contentOutcome;
  }

  async report(reportUrl: string): Promise<void> {
    this.reported.push(reportUrl);
  }
}
