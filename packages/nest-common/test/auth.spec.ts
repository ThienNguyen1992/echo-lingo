import { generateKeyPairSync, randomUUID } from 'node:crypto';

import { z } from 'zod';

import { readUserId } from '../src/auth/current-user-id';
import { ConfigError, env, validateEnv } from '../src/config/env';
import { ApiException } from '../src/errors/api-exception';

describe('env.ed25519Key (feature 002 JWT keys)', () => {
  const schema = z.object({
    KEY: env.ed25519Key({ kind: 'public', hint: 'run keys:jwt' }),
  });
  const pem = generateKeyPairSync('ed25519')
    .publicKey.export({ type: 'spki', format: 'pem' })
    .toString();

  it('parses a PEM key, also kept on one line with literal \\n', () => {
    expect(validateEnv('api-gateway', schema, { KEY: pem }).KEY.asymmetricKeyType).toBe('ed25519');
    const oneLine = pem.trim().split('\n').join('\\n');
    expect(validateEnv('api-gateway', schema, { KEY: oneLine }).KEY.asymmetricKeyType).toBe(
      'ed25519',
    );
  });

  it('rejects a missing, malformed or non-Ed25519 key without echoing it', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 1024 })
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();
    const problemOf = (KEY: string | undefined) => {
      try {
        validateEnv('api-gateway', schema, { KEY });
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        return (error as ConfigError).problems[0]?.problem;
      }
      throw new Error('expected a ConfigError');
    };
    expect(problemOf(undefined)).toBe('is required but not set');
    for (const KEY of ['not-a-key', rsa]) {
      expect(problemOf(KEY)).toBe('must be an Ed25519 SPKI public key in PEM form (run keys:jwt)');
    }
  });
});

describe('readUserId (CurrentUserId)', () => {
  it('returns the gateway-set learner id', () => {
    const id = randomUUID();
    expect(readUserId({ 'x-user-id': id })).toBe(id);
  });

  it('answers 401 UNAUTHENTICATED when the header is missing or not a UUID', () => {
    for (const value of [undefined, 'someone-else']) {
      try {
        readUserId({ 'x-user-id': value });
        throw new Error('expected an ApiException');
      } catch (error) {
        expect(error).toBeInstanceOf(ApiException);
        expect(error).toMatchObject({ code: 'UNAUTHENTICATED' });
        expect((error as ApiException).getStatus()).toBe(401);
      }
    }
  });
});
