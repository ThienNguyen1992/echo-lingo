import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';

import { MessagePlaybackService } from './message-playback.service';

/**
 * `GET /sessions/:id/messages/:messageId/audio` — the learner's own recording of a spoken
 * message, streamed with the MIME type it was sent with (FR-023).
 */
@Controller('sessions')
export class MessageAudioController {
  constructor(private readonly playback: MessagePlaybackService) {}

  @Get(':id/messages/:messageId/audio')
  async audio(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Res() res: Response,
  ): Promise<void> {
    const recording = await this.playback.recording(userId, id, messageId);
    res.status(200);
    res.setHeader('content-type', recording.mime);
    res.setHeader('content-length', String(recording.data.length));
    res.setHeader('cache-control', 'private, no-store');
    res.end(recording.data);
  }
}
