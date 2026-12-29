import { ERROR_CODES, Uuid } from '@echo-lingo/contracts';
import type { ReplaySentence } from '@echo-lingo/contracts';
import { APP_CONFIG, ApiException } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';

import { isMostlyVietnamese } from '../common/vietnamese';
import type { ConversationConfig } from '../config/env.schema';
import { LearnerProfileClient } from '../learners/learner-profile.client';
import type { LearnerProfile } from '../learners/learner-profile.client';
import { Clock } from '../mc/clock';
import { MessageRepository } from '../persistence/message.repository';
import type { MessageRecord } from '../persistence/records';
import { RecordingStorage } from '../recordings/recording-storage';
import type { StoredRecording } from '../recordings/recording-storage';
import { OrderedSynthesis } from '../speech/ordered-synthesis';
import { SentenceChunker } from '../speech/sentence-chunker';
import { SpeechClient } from '../speech/speech-client';
import { speakable } from '../turns/steps/synthesize-speech.step';

import { RECORDING_TTL_MS } from './session-view';
import { SessionsService } from './sessions.service';

const notFound = (what: string) =>
  new ApiException(404, ERROR_CODES.NOT_FOUND, `${what} not found`);

/** A partner reply ready to be spoken again. */
export interface Replay {
  sentences: string[];
  profile: Pick<LearnerProfile, 'preferredVoice' | 'speechRate'>;
}

/** Hearing a stored message again: the learner's own recording (FR-023) or a partner reply (FR-021). */
@Injectable()
export class MessagePlaybackService {
  constructor(
    private readonly sessions: SessionsService,
    private readonly messages: MessageRepository,
    private readonly storage: RecordingStorage,
    private readonly learners: LearnerProfileClient,
    private readonly speech: SpeechClient,
    private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'TTS_CONCURRENCY'>,
  ) {}

  /**
   * The learner's recording of a spoken message. Another learner's session, a typed message, an expired
   * or deleted recording are all the same 404; when the object is gone the key is cleared so the play
   * control disappears.
   */
  async recording(userId: string, sessionId: string, messageId: string): Promise<StoredRecording> {
    const message = await this.messageOf(userId, sessionId, messageId);
    const age = message ? this.clock.now().getTime() - message.createdAt.getTime() : 0;
    if (message?.author !== 'learner' || !message.audioKey || age >= RECORDING_TTL_MS) {
      throw notFound('Recording');
    }
    const recording = await this.storage.get(message.audioKey);
    if (!recording) {
      await this.messages.setAudioKey(message.id, null);
      throw notFound('Recording');
    }
    return recording;
  }

  /** The sentences of a partner message (else 404) and the learner's *current* voice and speed. */
  async replay(userId: string, sessionId: string, messageId: string): Promise<Replay> {
    const message = await this.messageOf(userId, sessionId, messageId);
    if (message?.author !== 'partner') throw notFound('Message');
    const chunker = new SentenceChunker();
    const sentences = [...chunker.push(message.content), ...chunker.flush()];
    if (sentences.length === 0) {
      throw new ApiException(422, ERROR_CODES.VALIDATION_FAILED, 'This message has no text');
    }
    return {
      // Like the first time: the voices know English sounds only.
      sentences: sentences.filter((sentence) => !isMostlyVietnamese(sentence)),
      profile: await this.learners.profile(userId),
    };
  }

  /** Speaks the sentences, handing each over in order as soon as it is ready; nothing is stored. */
  async speak(
    { sentences, profile }: Replay,
    deliver: (sentence: ReplaySentence) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const { preferredVoice: voice, speechRate: speed } = profile;
    const queue = new OrderedSynthesis(
      async (text) => {
        const spoken = speakable(text);
        return spoken ? this.speech.synthesize({ text: spoken, voice, speed }, { signal }) : null;
      },
      (index, spoken) =>
        deliver({
          index,
          text: sentences[index] ?? '',
          audioBase64: spoken ? spoken.audio.toString('base64') : null,
          mime: spoken?.mime ?? 'audio/ogg',
        }),
      { concurrency: this.config.TTS_CONCURRENCY, signal },
    );
    for (const sentence of sentences) queue.submit(sentence);
    await queue.drain();
  }

  private async messageOf(
    userId: string,
    sessionId: string,
    messageId: string,
  ): Promise<MessageRecord | null> {
    const session = await this.sessions.requireOwned(userId, sessionId);
    if (!Uuid.safeParse(messageId).success) return null;
    return this.messages.findInSession(session.id, messageId);
  }
}
