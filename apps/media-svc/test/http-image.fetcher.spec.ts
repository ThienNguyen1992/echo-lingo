import { HttpImageFetcher } from '../src/images/http-image.fetcher';
import {
  ImageGone,
  ImageTooLarge,
  ImageUnavailable,
  ImageUrlRejected,
} from '../src/images/image-searcher';

// T016 (feature 007, research R5.3): the strict download of a stock photo for the model.
const URL_OK = 'https://images.unsplash.com/photo-1?w=1080';
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const WEBP = Uint8Array.from(Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ', 'latin1'));

const answer = (body: Uint8Array | string, init: ResponseInit & { type?: string } = {}) =>
  new Response(body, {
    status: init.status ?? 200,
    headers: { 'content-type': init.type ?? 'image/jpeg', ...(init.headers as object) },
  });

function fetcherOf(
  respond: (url: string, init: RequestInit) => Response | Promise<Response>,
  limits?: { maxBytes: number; timeoutMs: number },
) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetcher = new HttpImageFetcher(async (url, init) => {
    calls.push({ url, init });
    return respond(url, init);
  }, limits);
  return { fetcher, calls };
}

describe('HttpImageFetcher', () => {
  it.each([
    ['image/jpeg', JPEG],
    ['image/png', PNG],
    ['image/webp', WEBP],
  ])('returns the bytes of a %s', async (type, bytes) => {
    const { fetcher } = fetcherOf(() => answer(bytes, { type }));
    const image = await fetcher.fetch(URL_OK);
    expect(image.mime).toBe(type);
    expect([...image.data]).toEqual([...bytes]);
  });

  it('accepts a content type with parameters, and a second host', async () => {
    const { fetcher } = fetcherOf(() => answer(JPEG, { type: 'Image/JPEG; charset=binary' }));
    expect((await fetcher.fetch('https://images.pexels.com/photos/1/a.jpeg')).mime).toBe(
      'image/jpeg',
    );
  });

  it('never leaves the system for an address that is not allowed', async () => {
    const { fetcher, calls } = fetcherOf(() => answer(JPEG));
    for (const url of [
      'http://images.unsplash.com/a.jpg',
      'https://example.com/a.jpg',
      'https://images.unsplash.com@evil.example/a.jpg',
      'https://user:pw@images.unsplash.com/a.jpg',
      'https://images.unsplash.com:444/a.jpg',
      'file:///etc/passwd',
      'nonsense',
    ]) {
      await expect(fetcher.fetch(url)).rejects.toBeInstanceOf(ImageUrlRejected);
    }
    expect(calls).toHaveLength(0);
  });

  it('does not follow a redirect', async () => {
    const { fetcher, calls } = fetcherOf(
      () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }),
    );
    await expect(fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageUnavailable);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.init.redirect).toBe('manual');
  });

  it('maps 404 and 410 to "gone" and other statuses to "not available"', async () => {
    for (const status of [404, 410]) {
      const { fetcher } = fetcherOf(() => new Response('no', { status }));
      await expect(fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageGone);
    }
    for (const status of [403, 500, 503]) {
      const { fetcher } = fetcherOf(() => new Response('no', { status }));
      await expect(fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageUnavailable);
    }
  });

  it('refuses a photo that is too big, from the header or from what it reads', async () => {
    const limits = { maxBytes: 16, timeoutMs: 1000 };
    const declared = fetcherOf(
      () => answer(JPEG, { headers: { 'content-length': '999' } }),
      limits,
    );
    await expect(declared.fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageTooLarge);
    const big = Uint8Array.from([0xff, 0xd8, 0xff, ...new Array<number>(40).fill(1)]);
    const streamed = fetcherOf(() => answer(big), limits);
    await expect(streamed.fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageTooLarge);
  });

  it('refuses a type that is not a jpeg, png or webp, and bytes that do not match the type', async () => {
    for (const type of ['text/html', 'image/svg+xml', 'image/gif', 'application/octet-stream']) {
      const { fetcher } = fetcherOf(() => answer('<svg/>', { type }));
      await expect(fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageUnavailable);
    }
    const lying = fetcherOf(() => answer('<html>not a photo</html>', { type: 'image/jpeg' }));
    await expect(lying.fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageUnavailable);
    const empty = fetcherOf(() => answer(new Uint8Array(), { type: 'image/png' }));
    await expect(empty.fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageUnavailable);
  });

  it('gives up at the deadline and when the caller gives up', async () => {
    const hang = (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    const slow = fetcherOf(hang, { maxBytes: 1000, timeoutMs: 20 });
    await expect(slow.fetcher.fetch(URL_OK)).rejects.toBeInstanceOf(ImageUnavailable);
    const controller = new AbortController();
    const caller = fetcherOf(hang);
    const result = caller.fetcher.fetch(URL_OK, controller.signal);
    controller.abort();
    await expect(result).rejects.toBeInstanceOf(ImageUnavailable);
  });

  it('turns a network failure into "not available" without the address in the message', async () => {
    const { fetcher } = fetcherOf(() => {
      throw new Error(`connect ECONNREFUSED ${URL_OK}`);
    });
    const error = await fetcher.fetch(URL_OK).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(ImageUnavailable);
    expect((error as Error).message).not.toContain('unsplash');
  });
});
