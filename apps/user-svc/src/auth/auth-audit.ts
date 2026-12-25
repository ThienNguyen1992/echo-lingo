import { PinoLogger } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

/** The account events an operator must be able to trace (T067). */
export type AuthEvent =
  | 'register'
  | 'login.success'
  | 'login.failure'
  | 'refresh.reuse'
  | 'logout'
  | 'google.signin'
  | 'google.created'
  | 'google.linked'
  | 'google.refused';

export interface AuthAuditFields {
  /** Known account only; never for a failed login (the email might not exist, FR-004). */
  userId?: string;
  /** A short code (error code, reason) — never an email, password or token. */
  reason?: string;
}

/**
 * One JSON line per account event: `{ audit, userId?, reason?, requestId, msg }`. The request id
 * comes from the logger (bound per request), so a line can be matched with the gateway's. By
 * design it takes no free text: emails, passwords and tokens cannot end up in these lines.
 */
@Injectable()
export class AuthAudit {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(AuthAudit.name);
  }

  record(event: AuthEvent, fields: AuthAuditFields = {}): void {
    const level = event === 'refresh.reuse' || event === 'google.refused' ? 'warn' : 'info';
    this.logger[level]({ audit: event, ...fields }, `auth ${event}`);
  }
}
