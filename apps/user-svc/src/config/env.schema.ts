import { PASSWORD_MIN_LENGTH } from '@echo-lingo/contracts';
import { env } from '@echo-lingo/nest-common';
import type { AppConfig } from '@echo-lingo/nest-common';
import { z } from 'zod';

const ED25519_HINT = 'run `npm run keys:jwt --workspace=user-svc` and paste both lines into .env';

/** user-svc settings (contracts/routing-and-logging.md + feature 002 contracts/auth-api.md). */
export const userEnvSchema = z.object({
  /** Its own database only (Principle I): role `user_svc` on `user_db`. */
  USER_DB_URL: env.url({ protocols: ['postgres', 'postgresql'] }),
  RABBITMQ_URL: env.url({ protocols: ['amqp', 'amqps'] }),

  /** Signs the 15-minute access tokens (EdDSA). Only user-svc holds the private key. */
  JWT_PRIVATE_KEY: env.ed25519Key({ kind: 'private', hint: ED25519_HINT }),
  JWT_PUBLIC_KEY: env.ed25519Key({ kind: 'public', hint: ED25519_HINT }),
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
