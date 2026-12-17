import { isAllowedImageUrl } from '../src/images/allowed-hosts';
import { cleanText, filterCandidates } from '../src/images/filter-candidates';
import { normaliseSubject } from '../src/images/normalise-subject';

// T010 (feature 007, FR-008, FR-030): the pure rules of the photo search.
const good = {
  provider: 'unsplash',
  imageId: 'a1',
  url: 'https://images.unsplash.com/photo-1?w=1080',
  thumbUrl: 'https://images.unsplash.com/photo-1?w=400',
  width: 4000,
  height: 2667,
  alt: 'A beach',
  photographer: 'Lan Pham',
  photographerUrl: 'https://unsplash.com/@lan',
  pageUrl: 'https://unsplash.com/photos/a1',
};

describe('normaliseSubject', () => {
  it.each([
    ['Da Nang!', 'da nang'],
    ['  da   NANG ', 'da nang'],
    ['Cho noi, Cai Rang', 'cho noi cai rang'],
    ['Chợ nổi', 'chợ nổi'],
  ])('reads %j as %j', (input, expected) => {
    expect(normaliseSubject(input)).toBe(expected);
  });

  it('cuts to 80 characters', () => {
    expect(normaliseSubject('a'.repeat(200))).toHaveLength(80);
  });
});

describe('filterCandidates', () => {
  it('keeps a good photo and the order it came in', () => {
    const second = { ...good, imageId: 'a2' };
    expect(filterCandidates([good, second]).map((photo) => photo.imageId)).toEqual(['a1', 'a2']);
  });

  it.each([
    ['a portrait photo', { width: 2000, height: 3000 }],
    ['a nearly square photo', { width: 2000, height: 1800 }],
    ['a small photo', { width: 900, height: 600 }],
    ['an address on another host', { url: 'https://example.com/a.jpg' }],
    ['an address that is not https', { url: 'http://images.unsplash.com/a.jpg' }],
    ['no photographer', { photographer: '' }],
    ['a photographer link on another site', { photographerUrl: 'https://example.com/@x' }],
    [
      'a report address with the wrong path',
      { reportUrl: 'https://api.unsplash.com/photos/a/likes' },
    ],
    ['an unknown service', { provider: 'flickr' }],
  ])('drops %s', (_name, change) => {
    expect(filterCandidates([{ ...good, ...change }])).toEqual([]);
  });

  it('drops anything that is not a photo object', () => {
    expect(filterCandidates([null, 'x', 42, {}, good])).toHaveLength(1);
  });

  it('counts a photo seen twice once, and keeps at most ten', () => {
    expect(filterCandidates([good, good])).toHaveLength(1);
    const many = Array.from({ length: 15 }, (_unused, index) => ({
      ...good,
      imageId: `p${index}`,
    }));
    expect(filterCandidates(many)).toHaveLength(10);
  });

  it('keeps the same id from two services as two photos', () => {
    const pexels = {
      ...good,
      provider: 'pexels',
      url: 'https://images.pexels.com/photos/1/a.jpeg',
      thumbUrl: 'https://images.pexels.com/photos/1/a.jpeg?h=350',
      photographerUrl: 'https://www.pexels.com/@lan',
      pageUrl: 'https://www.pexels.com/photo/1/',
    };
    expect(filterCandidates([good, pexels])).toHaveLength(2);
  });
});

describe('cleanText', () => {
  it('removes control characters, collapses spaces and cuts', () => {
    expect(cleanText('a\u0000b\n\nc   d', 100)).toBe('a b c d');
    expect(cleanText('x'.repeat(300), 200)).toHaveLength(200);
    expect(cleanText(null, 10)).toBe('');
  });
});

describe('isAllowedImageUrl', () => {
  it.each([
    'https://images.unsplash.com/photo-1?w=1080',
    'https://images.pexels.com/photos/1/a.jpeg',
  ])('allows %s', (url) => {
    expect(isAllowedImageUrl(url)).toBe(true);
  });

  it.each([
    'http://images.unsplash.com/a.jpg',
    'https://images.unsplash.com@evil.example/a.jpg',
    'https://user:pw@images.unsplash.com/a.jpg',
    'https://images.unsplash.com:8443/a.jpg',
    'https://evil.example/images.unsplash.com/a.jpg',
    'https://images.unsplash.com.evil.example/a.jpg',
    'https://plus.unsplash.com/a.jpg',
    'ftp://images.pexels.com/a.jpg',
    'file:///etc/passwd',
    'not a url',
    '',
  ])('refuses %s', (url) => {
    expect(isAllowedImageUrl(url)).toBe(false);
  });
});
