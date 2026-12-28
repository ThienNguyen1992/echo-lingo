import type { Me, SetPasswordRequest, UpdateProfileRequest } from '@echo-lingo/contracts';
import { ERROR_CODES } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import { PasswordHasher } from '../auth/password-hasher';
import { TokenService } from '../auth/token.service';
import { ProfileRepository } from '../persistence/profile.repository';
import type { UserWithProfile } from '../persistence/records';
import { UserRepository } from '../persistence/user.repository';
import { toMe } from '../users/me.mapper';

export interface UpdatedProfile {
  me: Me;
  /** Set when Profile.onboardingCompleted changed, so the token's `onb` claim must change too. */
  accessToken?: string;
}

/** data-model.md Profile.onboardingCompleted (research R6): a level and at least one goal. */
export function isOnboardingComplete(profile: {
  cefrLevel: string | null;
  goals: readonly string[];
}): boolean {
  return profile.cefrLevel !== null && profile.goals.length > 0;
}

/**
 * A beginner hears the partner speak slowly from the start. Only the first level sets this: a later
 * change of level never touches the speed, which is the learner's own choice by then.
 */
function withBeginnerSpeed(
  changes: UpdateProfileRequest,
  savedLevel: string | null,
): UpdateProfileRequest {
  const beginner = changes.cefrLevel === 'A1' || changes.cefrLevel === 'A2';
  return savedLevel === null && beginner ? { speechRate: 'slow', ...changes } : changes;
}

/**
 * The signed-in learner's own account and profile. Every method takes the id the gateway set
 * from the verified token (`@CurrentUserId()`), so a learner can only ever reach their own data
 * (US5).
 */
@Injectable()
export class ProfileService {
  constructor(
    private readonly users: UserRepository,
    private readonly profiles: ProfileRepository,
    private readonly tokens: TokenService,
    private readonly hasher: PasswordHasher,
  ) {}

  async getMe(userId: string): Promise<Me> {
    return toMe(await this.load(userId));
  }

  /** T043: saves the changes, recomputes onboarding and re-issues the token when `onb` flips. */
  async update(userId: string, request: UpdateProfileRequest): Promise<UpdatedProfile> {
    const user = await this.load(userId);
    const changes = withBeginnerSpeed(request, user.profile.cefrLevel);
    const next = { ...user.profile, ...changes };
    const onboardingCompleted = isOnboardingComplete(next);
    if (
      Object.keys(changes).length > 0 ||
      onboardingCompleted !== user.profile.onboardingCompleted
    ) {
      await this.profiles.update(userId, { ...changes, onboardingCompleted });
    }
    const me = toMe(await this.load(userId));
    if (onboardingCompleted === user.profile.onboardingCompleted) return { me };
    const { token } = await this.tokens.sign({ userId, onboardingCompleted });
    return { me, accessToken: token };
  }

  /**
   * T051 (FR-027): sets a new password (also for Google-only accounts). Other sessions are not
   * revoked and this one stays valid; the learner can sign in with the new password at once.
   */
  async setPassword(
    userId: string,
    body: SetPasswordRequest,
    now: Date = new Date(),
  ): Promise<void> {
    await this.load(userId);
    await this.users.setPasswordHash(userId, await this.hasher.hash(body.newPassword), now);
  }

  private async load(userId: string): Promise<UserWithProfile> {
    const user = await this.users.findById(userId);
    // A token can outlive its account by up to 15 minutes; treat it as signed out.
    if (!user) throw new ApiException(401, ERROR_CODES.UNAUTHENTICATED, 'Sign in to continue');
    return user;
  }
}
