// Feature 007 (tasks T005): writes the small photos the tests use, the same bytes every run.
//   node scripts/make-image-fixtures.mjs
// Everything is drawn here (no outside picture, no licence question). The 6 MB "too large" file is
// built inside the tests and never stored.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const unitDir = join(root, 'apps/conversation-svc/test/fixtures/images');
const webDir = join(root, 'apps/web/e2e/fixtures');
mkdirSync(unitDir, { recursive: true });
mkdirSync(webDir, { recursive: true });

/** A landscape scene made of simple shapes, so a model or a person can say what is in it. */
function scene({ sky, ground, accent, width, height }) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect width="${width}" height="${height}" fill="${sky}"/>
  <rect y="${height * 0.6}" width="${width}" height="${height * 0.4}" fill="${ground}"/>
  <circle cx="${width * 0.8}" cy="${height * 0.2}" r="${height * 0.09}" fill="#fff3b0"/>
  <rect x="${width * 0.15}" y="${height * 0.4}" width="${width * 0.2}" height="${height * 0.3}" fill="${accent}"/>
  <polygon points="${width * 0.12},${height * 0.4} ${width * 0.25},${height * 0.26} ${width * 0.38},${height * 0.4}" fill="#8d3b2c"/>
  <rect x="${width * 0.55}" y="${height * 0.5}" width="${width * 0.25}" height="${height * 0.12}" fill="#7a4a21"/>
</svg>`);
}

const jpeg = { quality: 80, mozjpeg: false };
const photo = async (spec, size = [640, 480]) =>
  sharp(scene({ ...spec, width: size[0], height: size[1] }));

const unit = {
  'small.jpg': (await photo({ sky: '#8ecae6', ground: '#5a9a3a', accent: '#e9c46a' })).jpeg(jpeg),
  'small.png': (await photo({ sky: '#bde0fe', ground: '#7ea34f', accent: '#f4a261' })).png(),
  'small.webp': (await photo({ sky: '#cdb4db', ground: '#6a994e', accent: '#ffafcc' })).webp({
    quality: 80,
  }),
};

for (const [name, image] of Object.entries(unit)) {
  writeFileSync(join(unitDir, name), await image.toBuffer());
}

// A photo with the details the server must remove: where it was taken and with what camera.
const withGps = await (
  await photo({ sky: '#90e0ef', ground: '#52b788', accent: '#ffb703' })
)
  .jpeg(jpeg)
  .withExif({
    IFD0: { Make: 'EchoCam', Model: 'EC-1', Software: 'fixture' },
    IFD3: {
      GPSLatitudeRef: 'N',
      GPSLatitude: '10/1 46/1 30/1',
      GPSLongitudeRef: 'E',
      GPSLongitude: '106/1 42/1 0/1',
    },
  })
  .toBuffer();
writeFileSync(join(unitDir, 'with-gps.jpg'), withGps);

// Not an image at all, with a picture's name; and a real jpg cut short.
writeFileSync(
  join(unitDir, 'text-renamed.jpg'),
  'This is only text. It is named like a photo to prove the type is read from the bytes.\n',
);
writeFileSync(
  join(unitDir, 'truncated.jpg'),
  withGps.subarray(0, Math.floor(withGps.length * 0.6)),
);

// A file that is tiny on disk but declares 64 megapixels (over the 40 megapixel limit).
const huge = await sharp({
  create: { width: 8000, height: 8000, channels: 3, background: '#808080' },
})
  .png({ compressionLevel: 9 })
  .toBuffer();
writeFileSync(join(unitDir, 'huge-pixels.png'), huge);

// Two photos for the page tests (a market scene and a beach scene, 1200 x 800).
const web = {
  'photo-market.jpg': { sky: '#f1faee', ground: '#a8dadc', accent: '#e63946' },
  'photo-beach.jpg': { sky: '#48cae4', ground: '#f4e285', accent: '#ff7b54' },
};
for (const [name, spec] of Object.entries(web)) {
  const image = await photo(spec, [1200, 800]);
  writeFileSync(join(webDir, name), await image.jpeg(jpeg).toBuffer());
}

console.log(`wrote fixtures to ${unitDir} and ${webDir}`);
