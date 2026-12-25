import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { AccountDeletionService } from './account-deletion.service';
import { AccountController } from './account.controller';

/** "Delete my account" (feature 015). Repositories come from the global PersistenceModule. */
@Module({
  imports: [AuthModule],
  controllers: [AccountController],
  providers: [AccountDeletionService],
})
export class AccountModule {}
