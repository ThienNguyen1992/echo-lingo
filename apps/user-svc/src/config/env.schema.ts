import { createPrivateKey, createPublicKey } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

import { PASSWORD_MIN_LENGTH } from '@echo-lingo/contracts';
import { env } from '@echo-lingo/nest-common';
import type { AppConfig } from '@echo-lingo/nest-common';
import { z } from 'zod';

const ED25519_HINT = 'run `npm run keys:jwt --workspace=user-svc` and paste both lines into .env';

/**
 * An Ed25519 PEM key, parsed into a KeyObject at startup so a bad key stops the service (FR-010)
 * instead of failing the first sign-in. `.env` files may keep the PEM on one line with `\n`.
 * The message never echoes the value: it is a secret.
 */
function ed25519Key(kind: 'private' | 'public') {
  const expected = `must be an Ed25519 ${kind === 'private' ? 'PKCS8 private' : 'SPKI public'} key in PEM form (${ED25519_HINT})`;
  return z
    .string({ error: `is required but not set (${ED25519_HINT})` })
    .transform((text, ctx): KeyObject => {
      const pem = text.replace(/\\n/g, '\n');
      try {
        const key = kind === 'private' ? createPrivateKey(pem) : createPublicKey(pem);
        if (key.asymmetricKeyType === 'ed25519') return key;
      } catch {
        // fall through to the issue below
      }
      ctx.addIssue({ code: 'custom', message: expected });
      return z.NEVER;
    });
}

/** user-svc settings (contracts/routing-and-logging.md + feature 002 contracts/auth-api.md). */
export const userEnvSchema = z.object({
  /** Its own database only (Principle I): role `user_svc` on `user_db`. */
  USER_DB_URL: env.url({ protocols: ['postgres', 'postgresql'] }),
  RABBITMQ_URL: env.url({ protocols: ['amqp', 'amqps'] }),

  /** Signs the 15-minute access tokens (EdDSA). Only user-svc holds the private key. */
  JWT_PRIVATE_KEY: ed25519Key('private'),
  JWT_PUBLIC_KEY: ed25519Key('public'),
  /** Signs the short-lived `el_oidc` cookie of a Google sign-in. */
  OIDC_COOKIE_SECRET: z
    .string({ error: 'is required but not set' })
    .min(32, { error: 'must be at least 32 characters long' }),
  GOOGLE_CLIENT_ID: env.string(),
  GOOGLE_CLIENT_SECRET: env.string(),
  GOOGLE_REDIRECT_URI: env.url({ protocols: ['http', 'https'] }),
  /** Tests point it at a mock OpenID provider. */
  GOOGLE_ISSUER: env.url({ protocols: ['http', 'https'], default: 'https://accounts.google.com' }),
  /** The web client: refresh and logout only accept requests from this origin. */
  WEB_ORIGIN: env.url({ protocols: ['http', 'https'] }),

  /** Optional demo learner, created at startup when both are set (T023). */
  DEMO_EMAIL: z.email({ error: 'must be an email address' }).optional(),
  DEMO_PASSWORD: z
    .string()
    .min(PASSWORD_MIN_LENGTH, { error: `must be at least ${PASSWORD_MIN_LENGTH} characters long` })
    .optional(),
});

export type UserConfig = AppConfig<typeof userEnvSchema>;
