import { ERROR_CODES, Uuid } from '@echo-lingo/contracts';
import type { ReplaySentence } from '@echo-lingo/contracts';
import { APP_CONFIG, ApiException, CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Inject, Param, Res } from '@nestjs/common';
import type { Response } from 'express';

import type { ConversationConfig } from '../config/env.schema';
import { LearnerProfileClient } from '../learners/learner-profile.client';
import { MessageRepository } from '../persistence/message.repository';
import { OrderedSynthesis } from '../speech/ordered-synthesis';
import { SentenceChunker } from '../speech/sentence-chunker';
import { SpeechClient } from '../speech/speech-client';
import { speakable } from '../turns/steps/synthesize-speech.step';

import { SessionsService } from './sessions.service';

/**
 * `GET /sessions/:id/messages/:messageId/speech` — replay of a partner reply (FR-021): its text is
 * cut into sentences and spoken again with the learner's *current* voice and speed, one NDJSON
 * line per sentence sent as soon as it is ready, in order. Nothing is stored, so replays do not
 * touch the conversation. Only the learner's own session and only partner messages (else 404).
 */
@Controller('sessions')
export class MessageSpeechController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly messages: MessageRepository,
    private readonly learners: LearnerProfileClient,
    private readonly speech: SpeechClient,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'TTS_CONCURRENCY'>,
  ) {}

  @Get(':id/messages/:messageId/speech')
  async replay(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Res() res: Response,
  ): Promise<void> {
    const session = await this.sessions.requireOwned(userId, id);
    const message = Uuid.safeParse(messageId).success
      ? await this.messages.findInSession(session.id, messageId)
      : null;
    if (message?.author !== 'partner') {
      throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Message not found');
    }
    const chunker = new SentenceChunker();
    const sentences = [...chunker.push(message.content), ...chunker.flush()];
    if (sentences.length === 0) {
      throw new ApiException(422, ERROR_CODES.VALIDATION_FAILED, 'This message has no text');
    }
    const { preferredVoice: voice, speechRate: speed } = await this.learners.profile(userId);

    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    res.status(200);
    res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('cache-control', 'private, no-store');
    res.setHeader('x-accel-buffering', 'no');
    res.flushHeaders();

    const queue = new OrderedSynthesis(
      async (text) => {
        const spoken = speakable(text);
        if (!spoken) return null;
        return this.speech.synthesize(
          { text: spoken, voice, speed },
          { signal: controller.signal },
        );
      },
      (index, spoken) => {
        const line: ReplaySentence = {
          index,
          text: sentences[index] ?? '',
          audioBase64: spoken ? spoken.audio.toString('base64') : null,
          mime: spoken?.mime ?? 'audio/ogg',
        };
        if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(line)}\n`);
      },
      { concurrency: this.config.TTS_CONCURRENCY, signal: controller.signal },
    );
    for (const sentence of sentences) queue.submit(sentence);
    await queue.drain();
    if (!res.writableEnded && !res.destroyed) res.end();
  }
}
