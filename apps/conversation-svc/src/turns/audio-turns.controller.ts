import { CurrentUserId } from '@echo-lingo/nest-common';
import {
  Body,
  Controller,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Response } from 'express';

import { AudioUploadInterceptor } from './audio-upload.interceptor';
import { TurnsService } from './turns.service';

/** The part of multer's file this controller uses (kept in memory by the interceptor). */
interface UploadedRecording {
  buffer: Buffer;
  size: number;
  mimetype: string;
}

/**
 * Internal `POST /sessions/:id/turns/audio` (multipart → SSE), called only by the gateway's socket
 * relay (contracts/voice-api.md). Fields: `audio` (the recording, ≤ 10 MB) and optional `voice`
 * (`false` = text reply only).
 */
@Controller('sessions')
export class AudioTurnsController {
  constructor(private readonly turns: TurnsService) {}

  @Post(':id/turns/audio')
  @UseInterceptors(AudioUploadInterceptor)
  turn(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @UploadedFile() file: UploadedRecording | undefined,
    @Body() body: { voice?: string } | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (!file || file.size === 0) {
      throw new UnprocessableEntityException('The recording is missing or empty');
    }
    return this.turns.runAudio(
      userId,
      id,
      { data: new Uint8Array(file.buffer), mime: file.mimetype },
      body?.voice !== 'false',
      res,
    );
  }
}
