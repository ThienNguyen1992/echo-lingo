import type { Me } from '@echo-lingo/contracts';
import { ERROR_CODES } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import { UserRepository } from '../persistence/user.repository';
import { toMe } from '../users/me.mapper';

/**
 * The signed-in learner's own account and profile. Every method takes the id the gateway set
 * from the verified token (`@CurrentUserId()`), so a learner can only ever reach their own data
 * (US5). PATCH and password changes come with US3/US4.
 */
@Injectable()
export class ProfileService {
  constructor(private readonly users: UserRepository) {}

  async getMe(userId: string): Promise<Me> {
    const user = await this.users.findById(userId);
    // A token can outlive its account by up to 15 minutes; treat it as signed out.
    if (!user) throw new ApiException(401, ERROR_CODES.UNAUTHENTICATED, 'Sign in to continue');
    return toMe(user);
  }
}
