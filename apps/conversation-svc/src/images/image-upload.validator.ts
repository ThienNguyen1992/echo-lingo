import { IMAGE_ERROR_CODES, IMAGE_LIMITS } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';
import sharp from 'sharp';

import type { StoredPicture } from './picture-memory';

/** FR-025: more than this many pixels is refused before it is decoded in full (a "decompression bomb"). */
export const UPLOAD_MAX_PIXELS = 40_000_000;
/** Quality of the JPEG the model gets: sharp enough to read a chart, small enough to send quickly. */
const JPEG_QUALITY = 82;
const ALLOWED_FORMATS: readonly string[] = ['jpeg', 'png', 'webp'];

/** A photo the learner added, checked, shrunk and stripped: the only copy that is ever kept. */
export interface PreparedUpload extends StoredPicture {
  mime: 'image/jpeg';
  width: number;
  height: number;
}

const refuse = (status: number, code: string, message: string) =>
  new ApiException(status, code, message);

/**
 * Adapter (https://refactoring.guru/design-patterns/adapter) over `sharp` (research R7): the type is read from the
 * bytes and never from the name or the browser's word; only jpeg, png and webp pass; the file must decode in full
 * and stay under 40 megapixels; the result is a JPEG with its longest side at most 1,568 px and no metadata (EXIF,
 * GPS and camera data are left out by default). The original bytes are not returned, so nothing else can keep them.
 */
@Injectable()
export class ImageUploadValidator {
  async prepare(data: Uint8Array): Promise<PreparedUpload> {
    if (data.byteLength > IMAGE_LIMITS.UPLOAD_MAX_BYTES) {
      throw refuse(413, IMAGE_ERROR_CODES.IMAGE_TOO_LARGE, 'The photo is too large');
    }
    if (data.byteLength === 0) {
      throw refuse(422, IMAGE_ERROR_CODES.IMAGE_UNREADABLE, 'The photo is empty');
    }
    const input = sharp(data, { limitInputPixels: UPLOAD_MAX_PIXELS, failOn: 'error' });
    const format = await this.formatOf(input);
    if (!ALLOWED_FORMATS.includes(format)) {
      throw refuse(415, IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED, 'Only jpg, png and webp photos');
    }
    return this.reencode(input);
  }

  private async formatOf(input: sharp.Sharp): Promise<string> {
    try {
      return (await input.metadata()).format ?? '';
    } catch {
      throw refuse(415, IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED, 'Only jpg, png and webp photos');
    }
  }

  private async reencode(input: sharp.Sharp): Promise<PreparedUpload> {
    try {
      const { data, info } = await input
        .rotate() // apply the camera's orientation first: the EXIF tag is dropped below
        .resize({
          width: IMAGE_LIMITS.UPLOAD_MAX_SIDE_PX,
          height: IMAGE_LIMITS.UPLOAD_MAX_SIDE_PX,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: JPEG_QUALITY })
        .toBuffer({ resolveWithObject: true });
      return {
        mime: 'image/jpeg',
        bytes: new Uint8Array(data),
        width: info.width,
        height: info.height,
      };
    } catch {
      throw refuse(422, IMAGE_ERROR_CODES.IMAGE_UNREADABLE, 'The photo cannot be read');
    }
  }
}
