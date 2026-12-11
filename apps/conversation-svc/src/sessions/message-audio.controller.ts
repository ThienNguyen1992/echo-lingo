import { ERROR_CODES, Uuid } from '@echo-lingo/contracts';
import { ApiException, CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';

import { MessageRepository } from '../persistence/message.repository';
import { RecordingStorage } from '../recordings/recording-storage';

import { RECORDING_TTL_MS } from './session-view';
import { SessionsService } from './sessions.service';

const notFound = () => new ApiException(404, ERROR_CODES.NOT_FOUND, 'Recording not found');

/**
 * `GET /sessions/:id/messages/:messageId/audio` — the learner's own recording of a spoken
 * message, streamed with the MIME type it was sent with (FR-023). Another learner's session, a
 * typed message, an expired or deleted recording are all the same 404; when the object is gone
 * the key is cleared so the play control disappears.
 */
@Controller('sessions')
export class MessageAudioController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly messages: MessageRepository,
    private readonly storage: RecordingStorage,
  ) {}

  @Get(':id/messages/:messageId/audio')
  async audio(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Res() res: Response,
  ): Promise<void> {
    const session = await this.sessions.requireOwned(userId, id);
    const message = Uuid.safeParse(messageId).success
      ? await this.messages.findInSession(session.id, messageId)
      : null;
    const fresh = message && Date.now() - message.createdAt.getTime() < RECORDING_TTL_MS;
    if (message?.author !== 'learner' || !message.audioKey || !fresh) throw notFound();

    const recording = await this.storage.get(message.audioKey);
    if (!recording) {
      await this.messages.setAudioKey(message.id, null);
      throw notFound();
    }
    res.status(200);
    res.setHeader('content-type', recording.mime);
    res.setHeader('content-length', String(recording.data.length));
    res.setHeader('cache-control', 'private, no-store');
    res.end(recording.data);
  }
}
