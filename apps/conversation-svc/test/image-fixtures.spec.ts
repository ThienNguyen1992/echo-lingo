import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import sharp from 'sharp';

// T005 (feature 007): the photos the upload tests rely on are what their names say. They are made by
// `node scripts/make-image-fixtures.mjs`; if one of these fails, run it again.
const dir = join(__dirname, 'fixtures', 'images');
const file = (name: string): Buffer => readFileSync(join(dir, name));

describe('image fixtures', () => {
  it.each([
    ['small.jpg', 'jpeg'],
    ['small.png', 'png'],
    ['small.webp', 'webp'],
    ['with-gps.jpg', 'jpeg'],
  ])('%s is a real %s picture', async (name, format) => {
    const meta = await sharp(file(name)).metadata();
    expect(meta.format).toBe(format);
    expect(meta.width).toBeGreaterThan(0);
  });

  it('with-gps.jpg carries a camera model and a GPS block, the others carry no EXIF', async () => {
    const withGps = await sharp(file('with-gps.jpg')).metadata();
    expect(withGps.exif?.includes(Buffer.from('EC-1'))).toBe(true);
    // Tag 0x8825 (GPS block pointer) written little-endian.
    expect(withGps.exif?.includes(Buffer.from([0x25, 0x88]))).toBe(true);
    for (const name of ['small.jpg', 'small.png', 'small.webp']) {
      expect((await sharp(file(name)).metadata()).exif).toBeUndefined();
    }
  });

  it('text-renamed.jpg is text and truncated.jpg is cut short', async () => {
    await expect(sharp(file('text-renamed.jpg')).metadata()).rejects.toThrow();
    await expect(sharp(file('truncated.jpg'), { failOn: 'error' }).toBuffer()).rejects.toThrow();
  });

  it('huge-pixels.png is small on disk but declares over 40 megapixels', async () => {
    const meta = await sharp(file('huge-pixels.png')).metadata();
    expect((meta.width ?? 0) * (meta.height ?? 0)).toBeGreaterThan(40_000_000);
    expect(file('huge-pixels.png').length).toBeLessThan(1_000_000);
  });
});
