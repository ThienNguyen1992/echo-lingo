import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';

/** The learner's own account (`/users/me`). Repositories come from PersistenceModule. */
@Module({
  imports: [AuthModule],
  controllers: [ProfileController],
  providers: [ProfileService],
})
export class ProfileModule {}
