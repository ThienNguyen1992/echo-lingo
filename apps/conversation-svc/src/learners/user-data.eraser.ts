import { Injectable, Logger } from '@nestjs/common';

import { LearnerDataRepository } from '../persistence/learner-data.repository';
import { RecordingStorage } from '../recordings/recording-storage';

/**
 * Erases what conversation-svc holds about one learner (feature 015 FR-005, FR-006): first the
 * rows (one transaction), then the saved recordings under the learner's own prefix. A storage
 * failure throws after the rows are gone, so the `user.deleted` event is retried and dead-lettered
 * instead of being lost; running it again is harmless (FR-007). Logs counts only (FR-011).
 */
@Injectable()
export class UserDataEraser {
  private readonly logger = new Logger(UserDataEraser.name);

  constructor(
    private readonly data: LearnerDataRepository,
    private readonly recordings: RecordingStorage,
  ) {}

  async erase(userId: string): Promise<void> {
    const rows = await this.data.deleteAllOf(userId);
    const recordings = await this.recordings.deleteByPrefix(`${userId}/`);
    this.logger.log({ ...rows, recordings }, 'learner data erased');
  }
}
