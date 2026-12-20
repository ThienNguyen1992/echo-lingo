import type { DeleteAccountRequest } from '@echo-lingo/contracts';
import { APP_CONFIG, CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Delete, HttpCode, HttpStatus, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';

import { clearRefreshCookie } from '../auth/refresh-cookie';
import type { UserConfig } from '../config/env.schema';

import { AccountDeletionService } from './account-deletion.service';
import { deleteAccountPipe } from './account.dto';

/**
 * `DELETE /users/me` (the gateway forwards `/api/users/me`; contracts/rest-and-events.md). The
 * learner id comes from `x-user-id`, never from the body. 204 with the refresh cookie cleared.
 */
@Controller('users')
export class AccountController {
  constructor(
    private readonly accounts: AccountDeletionService,
    @Inject(APP_CONFIG) private readonly config: Pick<UserConfig, 'WEB_ORIGIN'>,
  ) {}

  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMe(
    @CurrentUserId() userId: string,
    @Body(deleteAccountPipe) body: DeleteAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.accounts.delete(userId, body);
    clearRefreshCookie(res, this.config.WEB_ORIGIN);
  }
}
