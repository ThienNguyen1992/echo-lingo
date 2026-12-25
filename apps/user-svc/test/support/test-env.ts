import { generateKeyPairSync } from 'node:crypto';

const keys = generateKeyPairSync('ed25519');
/** PEM on one line with `\n`, as `npm run keys:jwt` prints it for `.env`. */
const oneLine = (pem: string) => pem.trim().replace(/\n/g, '\\n');

/** Valid user-svc settings whose servers do not exist: nothing listens on port 9 of localhost. */
export const TEST_ENV = {
  USER_DB_URL: 'postgresql://user_svc:pw@127.0.0.1:9/user_db',
  RABBITMQ_URL: 'amqp://echo:pw@127.0.0.1:9',
  JWT_PRIVATE_KEY: oneLine(keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()),
  JWT_PUBLIC_KEY: oneLine(keys.publicKey.export({ type: 'spki', format: 'pem' }).toString()),
  OIDC_COOKIE_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback',
  WEB_ORIGIN: 'http://localhost:3000',
};

export const TEST_PUBLIC_KEY = keys.publicKey;
