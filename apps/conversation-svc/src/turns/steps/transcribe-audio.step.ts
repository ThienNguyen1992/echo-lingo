import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';

import type { ConversationConfig } from '../../config/env.schema';
import { LearnerProfileClient } from '../../learners/learner-profile.client';
import { isUnderstood } from '../../speech/not-understood';
import { RepeatCounter } from '../../speech/repeat-counter';
import { pickRepeatPhrase } from '../../speech/repeat-phrases';
import { SpeechClient } from '../../speech/speech-client';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * First link of a spoken turn: recognises the recording while the learner profile is read (the
 * two do not depend on each other, so the turn does not wait for both one after the other).
 *
 * - Understood (words, confidence at or above `STT_MIN_CONFIDENCE`): the text becomes `input`
 *   and `transcript` tells the learner what was heard (FR-002, FR-029).
 * - Not understood (silence, noise, too unsure): nothing is stored, no model is called and the
 *   chain stops here after a temporary `repeat` notice with a spoken "please say that again"
 *   (FR-009, FR-010). The third miss in a row suggests moving closer or typing.
 *
 * Failures (`STT_UNAVAILABLE`, `AUDIO_INVALID`, `AUDIO_TOO_LARGE`) are thrown before the stream
 * opens, so nothing is stored.
 */
@Injectable()
export class TranscribeAudioStep extends TurnStep {
  readonly name = 'transcribe-audio';

  constructor(
    private readonly speech: SpeechClient,
    private readonly learners: LearnerProfileClient,
    private readonly repeats: RepeatCounter,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'STT_MIN_CONFIDENCE'>,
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
    if (!isUnderstood(stt, this.config.STT_MIN_CONFIDENCE)) {
      await this.askToRepeat(context);
      return;
    }
    this.repeats.reset(context.session.id);
    const text = stt.text.trim();
    context.input = text;
    context.speechDurationMs = Math.round(stt.durationSec * 1000);
    context.words = stt.words;
    context.emit.transcript(text, context.speechDurationMs);
    await next();
  }

  /** The temporary notice: text and (unless the voice is off) its speech; nothing is stored. */
  private async askToRepeat(context: TurnContext): Promise<void> {
    const sessionId = context.session.id;
    const { attempts, previous } = this.repeats.fail(sessionId);
    const text = pickRepeatPhrase(attempts, previous);
    this.repeats.said(sessionId, text);
    const spoken =
      context.voice && context.profile
        ? await this.speech
            .synthesize(
              { text, voice: context.profile.preferredVoice, speed: context.profile.speechRate },
              { signal: context.signal },
            )
            .catch(() => null)
        : null;
    context.emit.repeat({
      text,
      audioBase64: spoken ? spoken.audio.toString('base64') : null,
      mime: spoken?.mime ?? 'audio/ogg',
      attempts,
    });
  }
}
