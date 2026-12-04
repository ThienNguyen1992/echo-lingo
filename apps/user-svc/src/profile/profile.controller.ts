import type { Me } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Header } from '@nestjs/common';

import { ProfileService } from './profile.service';

/**
 * contracts/auth-api.md "Profile" (the gateway forwards `/api/users/*` as `/users/*`). No route
 * takes a learner id: it always comes from `x-user-id`, set by the gateway from the token.
 */
@Controller('users')
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get('me')
  @Header('cache-control', 'no-store')
  getMe(@CurrentUserId() userId: string): Promise<Me> {
    return this.profiles.getMe(userId);
  }
}
