import { isAllowedImageUrl } from './allowed-hosts';
import { IMAGE_FETCH_MAX_BYTES, IMAGE_FETCH_TIMEOUT_MS, ImageFetcher } from './image-fetcher';
import type { FetchedImage } from './image-fetcher';
import { ImageGone, ImageTooLarge, ImageUnavailable, ImageUrlRejected } from './image-searcher';

type FetchFunction = (url: string, init: RequestInit) => Promise<Response>;

const MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** What the first bytes of each type look like, so a wrong `Content-Type` is not believed. */
function matchesType(mime: FetchedImage['mime'], bytes: Uint8Array): boolean {
  const at = (offset: number, text: string) =>
    [...text].every((char, index) => bytes[offset + index] === char.charCodeAt(0));
  if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/png') return bytes[0] === 0x89 && at(1, 'PNG');
  return at(0, 'RIFF') && at(8, 'WEBP');
}

/** The type the answer says it has, when it is one of the three allowed. */
function typeOf(response: Response): FetchedImage['mime'] | undefined {
  const mime = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  return MIMES.find((candidate) => candidate === mime);
}

/** Why an answer cannot be used, from its status and headers alone; undefined when it can. */
function answerProblem(response: Response, maxBytes: number): Error | undefined {
  if (response.status === 404 || response.status === 410) return new ImageGone();
  if (response.status !== 200) {
    return new ImageUnavailable(`the photo service answered ${response.status}`);
  }
  if (!typeOf(response)) return new ImageUnavailable('the photo is not a jpeg, png or webp');
  const declared = Number(response.headers.get('content-length') ?? 0);
  return declared > maxBytes ? new ImageTooLarge() : undefined;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): `ImageFetcher` on `fetch`
 * (research R5.3). It is the only place that downloads what a saved address points to, so it is
 * strict: https on the two photo hosts and nothing else, a redirect is an error (never followed),
 * 3 MB at most (checked while reading, not only from the headers), 3 s in all, and only a jpeg, png
 * or webp whose first bytes agree with its type. 404 and 410 mean the service removed the photo.
 * The address is never logged or put in an error.
 */
export class HttpImageFetcher extends ImageFetcher {
  constructor(
    private readonly fetchFn: FetchFunction = (url, init) => fetch(url, init),
    private readonly limits = {
      maxBytes: IMAGE_FETCH_MAX_BYTES,
      timeoutMs: IMAGE_FETCH_TIMEOUT_MS,
    },
  ) {
    super();
  }

  async fetch(url: string, signal?: AbortSignal): Promise<FetchedImage> {
    if (!isAllowedImageUrl(url)) throw new ImageUrlRejected();
    const deadline = AbortSignal.timeout(this.limits.timeoutMs);
    const both = signal ? AbortSignal.any([signal, deadline]) : deadline;
    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        redirect: 'manual',
        signal: both,
        headers: { accept: 'image/jpeg,image/png,image/webp' },
      });
      return await this.read(response);
    } catch (error) {
      if (error instanceof ImageGone || error instanceof ImageUnavailable) throw error;
      throw new ImageUnavailable('the photo could not be fetched');
    }
  }

  private async read(response: Response): Promise<FetchedImage> {
    const problem = answerProblem(response, this.limits.maxBytes);
    if (problem) {
      await response.body?.cancel().catch(() => undefined);
      throw problem;
    }
    const type = typeOf(response) as FetchedImage['mime'];
    const data = await this.readBody(response);
    if (!matchesType(type, data)) throw new ImageUnavailable('the photo does not match its type');
    return { mime: type, data };
  }

  private async readBody(response: Response): Promise<Uint8Array> {
    const reader = response.body?.getReader();
    if (!reader) throw new ImageUnavailable('the photo has no body');
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > this.limits.maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ImageTooLarge();
      }
      parts.push(value);
    }
    if (total === 0) throw new ImageUnavailable('the photo is empty');
    return Uint8Array.from(Buffer.concat(parts));
  }
}
