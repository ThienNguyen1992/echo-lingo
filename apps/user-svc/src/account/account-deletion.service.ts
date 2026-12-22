import {
  ACCOUNT_ERROR_CODES,
  ERROR_CODES,
  ROUTING_KEYS,
  createEnvelope,
} from '@echo-lingo/contracts';
import type { DeleteAccountRequest } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { OutboxRelay } from '@echo-lingo/nest-common/messaging';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';

import { PasswordHasher } from '../auth/password-hasher';
import type { UserRecord } from '../persistence/records';
import { UserRepository } from '../persistence/user.repository';

/** One answer for every wrong confirmation: it never says which part was wrong (FR-002). */
export const confirmationInvalid = () =>
  new ApiException(
    HttpStatus.FORBIDDEN,
    ACCOUNT_ERROR_CODES.ACCOUNT_CONFIRMATION_INVALID,
    'The confirmation does not match this account',
  );

const unknownLearner = () =>
  new ApiException(HttpStatus.UNAUTHORIZED, ERROR_CODES.UNAUTHENTICATED, 'No such account');

/**
 * "Delete my account" (feature 015 US1). Checks the typed confirmation, then deletes the learner and
 * stores `user.deleted` in the outbox in one transaction; the other services erase their own data
 * when the relay publishes it (Observer, research R1). Neither the confirmation nor the e-mail is
 * ever logged, and the event carries the learner id only (FR-011).
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly relay: OutboxRelay,
  ) {}

  async delete(userId: string, body: DeleteAccountRequest): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) throw unknownLearner();
    if (!(await this.confirmed(user, body))) {
      this.logger.log('account deletion refused: confirmation does not match');
      throw confirmationInvalid();
    }
    const envelope = createEnvelope(ROUTING_KEYS.USER_DELETED, { userId: user.id });
    try {
      await this.users.deleteWithEvent(user.id, {
        eventId: envelope.eventId,
        type: envelope.type,
        envelope,
      });
    } catch (error) {
      // A concurrent delete removed the row first: the second request finds no account.
      if (!(await this.users.findById(userId))) throw unknownLearner();
      throw error;
    }
    this.logger.log('account deleted');
    void this.relay.kick();
  }

  /** A password account needs its password; an account without one needs its own e-mail. */
  private async confirmed(user: UserRecord, body: DeleteAccountRequest): Promise<boolean> {
    if (user.passwordHash !== null) {
      return (
        body.password !== undefined && (await this.hasher.verify(user.passwordHash, body.password))
      );
    }
    return (
      body.confirmEmail !== undefined &&
      body.confirmEmail.trim().toLowerCase() === user.email.toLowerCase()
    );
  }
}
