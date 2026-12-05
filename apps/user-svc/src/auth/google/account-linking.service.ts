import { AUTH_ERROR_CODES } from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import { Email } from '../../domain/email';
import type { AccountLink } from '../../persistence/identity.repository';
import {
  IdentityAlreadyLinkedError,
  IdentityRepository,
} from '../../persistence/identity.repository';
import type { UserWithProfile } from '../../persistence/records';
import { EmailAlreadyUsedError, UserRepository } from '../../persistence/user.repository';
import { defaultDisplayName } from '../../users/display-name';

import { ExternalSignInError } from './external-identity-provider';
import type { ExternalIdentity } from './external-identity-provider';

/** `result` of contracts/auth-api.md: what happened to the account. */
export type LinkOutcome = 'signed_in' | 'created' | 'linked';

export interface LinkResult {
  user: UserWithProfile;
  outcome: LinkOutcome;
}

const MAX_DISPLAY_NAME = 50;

/**
 * research R5 "safe merge": which account an external identity signs in to.
 * 1. Known (`provider`, `sub`) → its account; a changed Google email is ignored.
 * 2. Else an account with the same verified email → link it (unless it already has a different
 *    identity of that provider: GOOGLE_IDENTITY_CONFLICT). Linking ends the old password and every
 *    session, so whoever registered the email before its owner loses access (pre-hijacking).
 * 3. Else a new account (no password, email verified, onboarding not done).
 * The unique indexes are the final guard: a concurrent first sign-in that loses the race is
 * retried once and then finds the identity in step 1.
 */
@Injectable()
export class AccountLinkingService {
  private readonly logger = new Logger(AccountLinkingService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly identities: IdentityRepository,
  ) {}

  async resolve(identity: ExternalIdentity, now: Date = new Date()): Promise<LinkResult> {
    try {
      return await this.attempt(identity, now);
    } catch (error) {
      if (!(
        error instanceof IdentityAlreadyLinkedError || error instanceof EmailAlreadyUsedError
      )) {
        throw error;
      }
      return this.attempt(identity, now);
    }
  }

  private async attempt(identity: ExternalIdentity, now: Date): Promise<LinkResult> {
    const known = await this.identities.findBySubject(identity.provider, identity.subject);
    if (known) {
      const user = await this.users.findById(known.userId);
      if (!user) throw new Error(`Identity ${known.id} points to a missing user`);
      return { user, outcome: 'signed_in' };
    }

    const email = Email.parse(identity.email);
    const account = { provider: identity.provider, providerSubject: identity.subject };
    const existing = await this.users.findByEmail(email);
    if (!existing) {
      const user = await this.identities.createWithIdentity(
        {
          email,
          passwordHash: null,
          emailVerified: true,
          displayName: displayNameFrom(identity.name) ?? defaultDisplayName(email),
          avatarUrl: identity.picture,
        },
        { ...account, emailAtLink: email.value },
      );
      return { user, outcome: 'created' };
    }

    if (existing.identities.some((i) => i.provider === identity.provider)) {
      this.logger.warn(
        `Refused ${identity.provider} sign-in: the email belongs to another identity`,
      );
      throw new ExternalSignInError(
        AUTH_ERROR_CODES.GOOGLE_IDENTITY_CONFLICT,
        'This email is already linked to a different Google account',
      );
    }
    const link: AccountLink = {
      userId: existing.id,
      identity: { ...account, emailAtLink: email.value },
      fill: emptyFieldsFilled(existing, identity, email),
      at: now,
    };
    const user = await this.identities.linkToAccount(link);
    this.logger.log(`Linked ${identity.provider} to account ${existing.id}; other sessions ended`);
    return { user, outcome: 'linked' };
  }
}

function displayNameFrom(name: string | null): string | null {
  const trimmed = name?.trim();
  return trimmed ? [...trimmed].slice(0, MAX_DISPLAY_NAME).join('') : null;
}

/**
 * FR-024/FR-025: only empty fields take Google's value. A display name still equal to the
 * sign-up default (the email local part) was never chosen by the learner, so it counts as empty;
 * any name the learner typed is kept.
 */
function emptyFieldsFilled(
  user: UserWithProfile,
  identity: ExternalIdentity,
  email: Email,
): AccountLink['fill'] {
  const fill: AccountLink['fill'] = {};
  const name = displayNameFrom(identity.name);
  const current = user.profile.displayName.trim();
  if (name && (!current || current === defaultDisplayName(email))) fill.displayName = name;
  if (identity.picture && !user.profile.avatarUrl) fill.avatarUrl = identity.picture;
  return fill;
}
