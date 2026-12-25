import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Delete, HttpCode } from '@nestjs/common';

import { RecordingsService } from './recordings.service';

@Controller('recordings')
export class RecordingsController {
  constructor(private readonly recordings: RecordingsService) {}

  /** `DELETE /recordings` — removes every recording of the signed-in learner (and only theirs). */
  @Delete()
  @HttpCode(204)
  async deleteAll(@CurrentUserId() userId: string): Promise<void> {
    await this.recordings.deleteAll(userId);
  }
}
