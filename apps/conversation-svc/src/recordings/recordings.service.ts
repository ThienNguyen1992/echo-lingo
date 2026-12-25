import { Injectable, Logger } from '@nestjs/common';

import { MessageRepository } from '../persistence/message.repository';

import { RecordingStorage } from './recording-storage';

/** "Delete all my recordings" (FR-025): the objects of the learner and the keys that point at them. */
@Injectable()
export class RecordingsService {
  private readonly logger = new Logger(RecordingsService.name);

  constructor(
    private readonly storage: RecordingStorage,
    private readonly messages: MessageRepository,
  ) {}

  /** Idempotent: nothing to delete is not an error. Only the learner's own prefix is touched. */
  async deleteAll(userId: string): Promise<void> {
    const removed = await this.storage.deleteByPrefix(`${userId}/`);
    await this.messages.clearAudioKeysOf(userId);
    this.logger.log(`deleted ${removed} recording(s) of a learner`);
  }
}
