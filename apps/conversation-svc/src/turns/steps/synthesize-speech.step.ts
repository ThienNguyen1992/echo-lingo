import { DEFAULT_VOICE_ID } from '@echo-lingo/contracts';
import type { SpeechRate, VoiceId } from '@echo-lingo/contracts';
import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../../config/env.schema';
import { LearnerProfileClient } from '../../learners/learner-profile.client';
import { SpeechClient } from '../../speech/speech-client';
import { SpeakingEmitter } from '../speaking-emitter';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

interface VoiceChoice {
  voice: VoiceId;
  speed: SpeechRate;
}

/** Used when the learner's profile cannot be read: the reply is still spoken. */
const DEFAULT_CHOICE: VoiceChoice = { voice: DEFAULT_VOICE_ID, speed: 'normal' };

/**
 * Around-advice in the chain of responsibility: it wraps `next()` so the reply is spoken *while*
 * the model is still writing it, without changing the other steps (research R6). It swaps the
 * turn's emitter for a `SpeakingEmitter`, runs the rest of the chain (generate, store), then
 * says the last sentence and waits for the audio before the held `done` goes out. With
 * `voice: false` it does nothing, and a sentence whose speech fails is sent as "no audio".
 */
@Injectable()
export class SynthesizeSpeechStep extends TurnStep {
  readonly name = 'synthesize-speech';
  private readonly logger = new Logger(SynthesizeSpeechStep.name);

  constructor(
    private readonly speech: SpeechClient,
    private readonly learners: LearnerProfileClient,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'TTS_CONCURRENCY'>,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    if (!context.voice) return next();
    // Read in parallel with the model: it is only awaited when the first sentence is ready.
    const choice = this.choice(context);
    const speaker = new SpeakingEmitter(context.emit, {
      synthesize: async (text) => {
        const spoken = speakable(text);
        if (!spoken) return null;
        const { voice, speed } = await choice;
        return this.speech.synthesize({ text: spoken, voice, speed }, { signal: context.signal });
      },
      concurrency: this.config.TTS_CONCURRENCY,
      signal: context.signal,
      onFirstAudio: () => context.timer.mark('firstAudioMs'),
    });
    context.emit = speaker;
    try {
      await next();
    } finally {
      await speaker.finish();
    }
  }

  private choice(context: TurnContext): Promise<VoiceChoice> {
    if (context.profile) {
      return Promise.resolve({
        voice: context.profile.preferredVoice,
        speed: context.profile.speechRate,
      });
    }
    return this.learners.profile(context.session.userId).then(
      (profile) => {
        context.profile = profile;
        return { voice: profile.preferredVoice, speed: profile.speechRate };
      },
      (error: unknown) => {
        this.logger.warn(`voice settings unavailable, using the default (${String(error)})`);
        return DEFAULT_CHOICE;
      },
    );
  }
}

/** The text without markdown marks the model may add, so the voice does not read "asterisk". */
export function speakable(sentence: string): string {
  return sentence
    .replace(/[*_`#>~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
