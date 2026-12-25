import { isAllowedImageUrl } from './allowed-hosts';
import { ImageFetcher } from './image-fetcher';
import type { FetchedImage } from './image-fetcher';
import { ImageGone, ImageUrlRejected } from './image-searcher';

/** A 1×1 PNG, the same for every address. */
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
);

/** Word in an address that makes the fake answer "gone", like a removed photo. */
export const FAKE_GONE = 'gone';

/**
 * Fake of the photo fetch (constitution Principle III): the same address rules as the real one, a
 * tiny picture as the answer, and "gone" in the address for a removed photo. Remembers what it was asked.
 */
export class FakeImageFetcher extends ImageFetcher {
  readonly urls: string[] = [];

  async fetch(url: string): Promise<FetchedImage> {
    if (!isAllowedImageUrl(url)) throw new ImageUrlRejected();
    this.urls.push(url);
    if (url.includes(FAKE_GONE)) throw new ImageGone();
    return { mime: 'image/png', data: TINY_PNG };
  }
}
