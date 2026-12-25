import { Injectable, Logger } from '@nestjs/common';

import { MessageRepository } from '../../persistence/message.repository';
import { recordingKey, RecordingStorage } from '../../recordings/recording-storage';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Keeps the learner's own recording when their profile allows it (FR-023, FR-024). It runs after
 * the learner message is stored and uploads in the background: the turn does not wait for the
 * upload and a failed upload changes nothing for the learner (the message has no play control).
 * With `saveRecordings` off nothing is uploaded. Neither audio nor the key is ever logged.
 */
@Injectable()
export class StoreRecordingStep extends TurnStep {
  readonly name = 'store-recording';
  private readonly logger = new Logger(StoreRecordingStep.name);

  constructor(
    private readonly storage: RecordingStorage,
    private readonly messages: MessageRepository,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const { audio, learnerMessage, profile } = context;
    if (audio && learnerMessage && profile?.saveRecordings) {
      const key = recordingKey(context.session.userId, context.session.id, learnerMessage.id);
      void this.keep(key, learnerMessage.id, audio.data, audio.mime);
    }
    await next();
  }

  private async keep(key: string, messageId: string, data: Uint8Array, mime: string) {
    try {
      await this.storage.put(key, data, mime);
      await this.messages.setAudioKey(messageId, key);
    } catch (error) {
      // Only the kind of failure: the error text may carry the key.
      this.logger.warn(`could not keep a recording (${(error as Error).name})`);
    }
  }
}
