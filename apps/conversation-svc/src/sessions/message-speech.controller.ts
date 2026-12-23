import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';

import { MessagePlaybackService } from './message-playback.service';

/**
 * `GET /sessions/:id/messages/:messageId/speech` — replay of a partner reply (FR-021): its text is
 * cut into sentences and spoken again with the learner's *current* voice and speed, one NDJSON
 * line per sentence sent as soon as it is ready, in order. Nothing is stored, so replays do not
 * touch the conversation. Only the learner's own session and only partner messages (else 404).
 */
@Controller('sessions')
export class MessageSpeechController {
  constructor(private readonly playback: MessagePlaybackService) {}

  @Get(':id/messages/:messageId/speech')
  async replay(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Res() res: Response,
  ): Promise<void> {
    // Before the headers: what is wrong with the request must still be able to answer 404 or 422.
    const replay = await this.playback.replay(userId, id, messageId);
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    res.status(200);
    res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('cache-control', 'private, no-store');
    res.setHeader('x-accel-buffering', 'no');
    res.flushHeaders();

    const open = () => !res.writableEnded && !res.destroyed;
    await this.playback.speak(
      replay,
      (sentence) => {
        if (open()) res.write(`${JSON.stringify(sentence)}\n`);
      },
      controller.signal,
    );
    if (open()) res.end();
  }
}
