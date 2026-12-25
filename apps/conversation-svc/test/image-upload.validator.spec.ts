import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { IMAGE_ERROR_CODES, IMAGE_LIMITS } from '@echo-lingo/contracts';
import sharp from 'sharp';

import { ImageUploadValidator } from '../src/images/image-upload.validator';

// T053 (feature 007, US4): what an uploaded photo has to be, and what is left of it afterwards.

const fixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'images', name)));

describe('ImageUploadValidator', () => {
  const validator = new ImageUploadValidator();

  async function refusal(data: Uint8Array): Promise<{ code: string; status: number }> {
    try {
      await validator.prepare(data);
    } catch (error) {
      const { code, status } = error as { code: string; status: number };
      return { code, status };
    }
    throw new Error('the file was accepted');
  }

  it.each(['small.jpg', 'small.png', 'small.webp'])(
    'accepts %s and returns a JPEG',
    async (name) => {
      const prepared = await validator.prepare(fixture(name));
      expect(prepared.mime).toBe('image/jpeg');
      const meta = await sharp(prepared.bytes).metadata();
      expect(meta.format).toBe('jpeg');
      expect([meta.width, meta.height]).toEqual([prepared.width, prepared.height]);
    },
  );

  it('keeps a small picture as large as it was and shrinks a big one to 1568 px on its longest side', async () => {
    const small = await validator.prepare(fixture('small.jpg'));
    expect([small.width, small.height]).toEqual([640, 480]);
    const big = await sharp({
      create: { width: 4000, height: 3000, channels: 3, background: '#3a7' },
    })
      .jpeg()
      .toBuffer();
    const prepared = await validator.prepare(new Uint8Array(big));
    expect(Math.max(prepared.width, prepared.height)).toBe(IMAGE_LIMITS.UPLOAD_MAX_SIDE_PX);
    expect(prepared.height).toBe(Math.round((3000 / 4000) * IMAGE_LIMITS.UPLOAD_MAX_SIDE_PX));
  });

  it('leaves no EXIF, GPS or camera data in what it returns', async () => {
    const original = await sharp(fixture('with-gps.jpg')).metadata();
    expect(original.exif).toBeDefined(); // the fixture does carry them
    const prepared = await validator.prepare(fixture('with-gps.jpg'));
    const meta = await sharp(prepared.bytes).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(Buffer.from(prepared.bytes).includes(Buffer.from('Exif'))).toBe(false);
  });

  it('turns a picture the camera stored sideways upright before it drops the tag', async () => {
    const sideways = await sharp({
      create: { width: 200, height: 100, channels: 3, background: '#c33' },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const prepared = await validator.prepare(new Uint8Array(sideways));
    expect([prepared.width, prepared.height]).toEqual([100, 200]);
  });

  it('puts a transparent png on white, not black', async () => {
    const clear = await sharp({
      create: { width: 40, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    const prepared = await validator.prepare(new Uint8Array(clear));
    const { data } = await sharp(prepared.bytes).raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(240);
  });

  it('refuses a text file that has a jpg name, by what the bytes are', async () => {
    expect(await refusal(fixture('text-renamed.jpg'))).toEqual({
      code: IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED,
      status: 415,
    });
  });

  it('refuses a PDF and a gif', async () => {
    const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    expect((await refusal(pdf)).code).toBe(IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED);
    const gif = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } })
      .gif()
      .toBuffer();
    expect(await refusal(new Uint8Array(gif))).toEqual({
      code: IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED,
      status: 415,
    });
  });

  it('refuses a truncated jpg as unreadable', async () => {
    expect(await refusal(fixture('truncated.jpg'))).toEqual({
      code: IMAGE_ERROR_CODES.IMAGE_UNREADABLE,
      status: 422,
    });
  });

  it('refuses a png over 40 megapixels', async () => {
    const { code } = await refusal(fixture('huge-pixels.png'));
    expect([IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED, IMAGE_ERROR_CODES.IMAGE_UNREADABLE]).toContain(
      code,
    );
  });

  it('refuses 6 MB as too large before it reads a single pixel', async () => {
    const six = new Uint8Array(6 * 1024 * 1024); // not an image at all: the size is checked first
    expect(await refusal(six)).toEqual({ code: IMAGE_ERROR_CODES.IMAGE_TOO_LARGE, status: 413 });
  });

  it('refuses an empty file', async () => {
    expect((await refusal(new Uint8Array(0))).code).toBe(IMAGE_ERROR_CODES.IMAGE_UNREADABLE);
  });
});
