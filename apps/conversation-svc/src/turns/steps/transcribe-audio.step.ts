import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import { LearnerProfileClient } from '../../learners/learner-profile.client';
import { SpeechClient } from '../../speech/speech-client';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * First link of a spoken turn: recognises the recording while the learner profile is read (the
 * two do not depend on each other, so the turn does not wait for both one after the other), then
 * hands the text on as `input` and tells the learner what was heard with `transcript`
 * (FR-002, FR-029). Failures (`STT_UNAVAILABLE`, `AUDIO_INVALID`, `AUDIO_TOO_LARGE`) are thrown
 * before the stream opens, so nothing is stored. No speech found stops the turn with a validation
 * error here; the natural "please say that again" reply is US3.
 */
@Injectable()
export class TranscribeAudioStep extends TurnStep {
  readonly name = 'transcribe-audio';

  constructor(
    private readonly speech: SpeechClient,
    private readonly learners: LearnerProfileClient,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const { audio } = context;
    if (!audio) throw new Error('TranscribeAudioStep needs a recording');
    const [stt, profile] = await Promise.all([
      this.speech.transcribe(audio.data, audio.mime, { signal: context.signal }),
      this.learners.profile(context.session.userId),
    ]);
    context.timer.mark('sttMs');
    context.profile = profile;
    const text = stt.text.trim();
    if (!text) {
      throw new ApiException(422, 'AUDIO_INVALID', 'No speech was found in the recording');
    }
    context.input = text;
    context.speechDurationMs = Math.round(stt.durationSec * 1000);
    context.words = stt.words;
    context.emit.transcript(text, context.speechDurationMs);
    await next();
  }
}
