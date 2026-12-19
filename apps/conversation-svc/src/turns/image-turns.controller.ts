import { IMAGE_ERROR_CODES } from '@echo-lingo/contracts';
import { CurrentUserId, ApiException } from '@echo-lingo/nest-common';
import { Body, Controller, Param, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';

import { ImageUploadInterceptor } from './image-upload.interceptor';
import { TurnsService } from './turns.service';

/** The part of multer's file this controller uses (kept in memory by the interceptor). */
interface UploadedPhoto {
  buffer: Buffer;
  size: number;
}

/**
 * Internal `POST /sessions/:id/turns/image` (multipart → SSE), called only by the gateway's socket
 * relay (contracts/rest-and-events.md §3). Fields: `image` (the photo, ≤ 5 MB), optional `text`
 * (a caption, ≤ 1,000 characters) and optional `voice` (`false` = text reply only).
 */
@Controller('sessions')
export class ImageTurnsController {
  constructor(private readonly turns: TurnsService) {}

  @Post(':id/turns/image')
  @UseInterceptors(ImageUploadInterceptor)
  turn(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @UploadedFile() file: UploadedPhoto | undefined,
    @Body() body: { text?: string; voice?: string } | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (!file || file.size === 0) {
      throw new ApiException(
        422,
        IMAGE_ERROR_CODES.IMAGE_UNREADABLE,
        'The photo is missing or empty',
      );
    }
    return this.turns.runImage(userId, id, new Uint8Array(file.buffer), body, res);
  }
}
