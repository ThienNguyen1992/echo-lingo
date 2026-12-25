import { z } from 'zod';

/**
 * Account deletion contracts (feature 015, specs/015-account-deletion/data-model.md and
 * contracts/rest-and-events.md). Shared by user-svc, the gateway and the web client.
 */

/** Machine-readable error codes of `DELETE /api/users/me`. */
export const ACCOUNT_ERROR_CODES = {
  ACCOUNT_CONFIRMATION_INVALID: 'ACCOUNT_CONFIRMATION_INVALID',
} as const;
export type AccountErrorCode = (typeof ACCOUNT_ERROR_CODES)[keyof typeof ACCOUNT_ERROR_CODES];

/** Bounds of the typed confirmation (data-model.md DeleteAccountRequest). */
export const ACCOUNT_CONFIRMATION_LIMITS = {
  password: { min: 1, max: 128 },
  email: { min: 3, max: 254 },
} as const;

/**
 * `DELETE /api/users/me` body (FR-002): the current password for an account with a password, or the
 * account's own e-mail for one without. Exactly one of the two; never stored or logged.
 */
export const DeleteAccountRequest = z
  .strictObject({
    password: z
      .string()
      .min(ACCOUNT_CONFIRMATION_LIMITS.password.min)
      .max(ACCOUNT_CONFIRMATION_LIMITS.password.max)
      .optional(),
    confirmEmail: z
      .string()
      .min(ACCOUNT_CONFIRMATION_LIMITS.email.min)
      .max(ACCOUNT_CONFIRMATION_LIMITS.email.max)
      .optional(),
  })
  .refine((body) => (body.password === undefined) !== (body.confirmEmail === undefined), {
    error: 'exactly one of password or confirmEmail is required',
  });
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequest>;
