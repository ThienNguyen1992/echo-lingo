import { Global, Module } from '@nestjs/common';

import { LearnerProfileClient } from './learner-profile.client';

@Global()
@Module({ providers: [LearnerProfileClient], exports: [LearnerProfileClient] })
export class LearnersModule {}
