import { Global, Module } from '@nestjs/common';

import { LearnerProfileClient } from './learner-profile.client';
import { UserDataEraser } from './user-data.eraser';
import { UserDeletedConsumer } from './user-deleted.consumer';

/** What the service knows about the learner: the profile (read) and the erasure on deletion. */
@Global()
@Module({
  providers: [LearnerProfileClient, UserDataEraser, UserDeletedConsumer],
  exports: [LearnerProfileClient],
})
export class LearnersModule {}
