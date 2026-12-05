import type { Email } from '../domain/email';

/**
 * data-model.md Profile.displayName default when nothing better is known (a password sign-up
 * without a name, a Google account without one): the email local part.
 */
export function defaultDisplayName(email: Email): string {
  return email.localPart.slice(0, 50) || 'Learner';
}
