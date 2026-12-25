import { ImageCandidate } from '@echo-lingo/contracts';

import { FakeImageFetcher } from '../src/images/fake-image.fetcher';
import { FakeImageSearcher, FAKE_PHOTOS_PER_SUBJECT } from '../src/images/fake-image.searcher';
import {
  ImageGone,
  ImageQuotaExhausted,
  ImageUnavailable,
  ImageUrlRejected,
} from '../src/images/image-searcher';

// T011 (feature 007): the fakes answer like the real thing, so the chain can be tested without a key.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };

describe('FakeImageSearcher', () => {
  it('gives four valid, different photos for any subject', async () => {
    const outcome = await new FakeImageSearcher().search('My Khe beach', CONTEXT);
    expect(outcome.source).toBe('api');
    expect(outcome.candidates).toHaveLength(FAKE_PHOTOS_PER_SUBJECT);
    for (const photo of outcome.candidates)
      expect(ImageCandidate.safeParse(photo).success).toBe(true);
    expect(new Set(outcome.candidates.map((photo) => photo.imageId)).size).toBe(4);
  });

  it('gives the second service its own shape', async () => {
    const outcome = await new FakeImageSearcher({ provider: 'pexels' }).search('market', CONTEXT);
    expect(outcome.candidates.every((photo) => photo.provider === 'pexels')).toBe(true);
    expect(outcome.candidates.every((photo) => ImageCandidate.safeParse(photo).success)).toBe(true);
    expect(outcome.candidates[0]?.reportUrl).toBeUndefined();
  });

  it('gives different photos of the second service for subjects of the same length', async () => {
    const fake = new FakeImageSearcher({ provider: 'pexels' });
    const photos = [
      ...(await fake.search('place 1', CONTEXT)).candidates,
      ...(await fake.search('place 2', CONTEXT)).candidates,
    ];
    expect(new Set(photos.map((photo) => photo.imageId)).size).toBe(8);
  });

  it('gives the same photos for the same subject however it is written', async () => {
    const fake = new FakeImageSearcher();
    const a = await fake.search('Da Nang!', CONTEXT);
    const b = await fake.search('da  nang', CONTEXT);
    expect(a.candidates).toEqual(b.candidates);
  });

  it('finds nothing for "nothing-found" and fails on request', async () => {
    const fake = new FakeImageSearcher();
    expect((await fake.search('nothing-found', CONTEXT)).candidates).toEqual([]);
    await expect(fake.search('quota please', CONTEXT)).rejects.toBeInstanceOf(ImageQuotaExhausted);
    await expect(fake.search('unavailable', CONTEXT)).rejects.toBeInstanceOf(ImageUnavailable);
    fake.failing = true;
    await expect(fake.search('paris', CONTEXT)).rejects.toBeInstanceOf(ImageUnavailable);
  });

  it('counts its calls and remembers the subjects', async () => {
    const fake = new FakeImageSearcher();
    await fake.search('paris', CONTEXT);
    await fake.search('louvre', CONTEXT);
    expect(fake.calls).toBe(2);
    expect(fake.subjects).toEqual(['paris', 'louvre']);
  });
});

describe('FakeImageFetcher', () => {
  it('returns a tiny picture for an allowed address and refuses others', async () => {
    const fetcher = new FakeImageFetcher();
    const image = await fetcher.fetch('https://images.unsplash.com/fake-paris-1?w=1080');
    expect(image.mime).toBe('image/png');
    expect(image.data.length).toBeGreaterThan(20);
    await expect(fetcher.fetch('https://example.com/a.png')).rejects.toBeInstanceOf(
      ImageUrlRejected,
    );
    await expect(
      fetcher.fetch('https://images.pexels.com/photos/gone/a.jpeg'),
    ).rejects.toBeInstanceOf(ImageGone);
  });
});
