import { generateKeyPairSync } from 'node:crypto';

import { ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER } from '@echo-lingo/contracts';
import { decodeProtectedHeader, errors, SignJWT } from 'jose';

import { TokenService } from '../src/auth/token.service';

// T015: claims, 15-minute expiry, signature rejected with a wrong key.

const USER_ID = '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10';
const NOW = new Date('2026-12-04T08:00:00Z');
const NOW_S = NOW.getTime() / 1000;

function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { JWT_PRIVATE_KEY: privateKey, JWT_PUBLIC_KEY: publicKey };
}

const at = (secondsAfterNow: number) => new Date(NOW.getTime() + secondsAfterNow * 1000);

describe('TokenService', () => {
  const keys = keyPair();
  const tokens = new TokenService(keys);

  it('signs the claims of data-model.md AccessTokenClaims with EdDSA', async () => {
    const { token, claims } = await tokens.sign(
      { userId: USER_ID, onboardingCompleted: false },
      NOW,
    );
    expect(claims).toEqual({
      sub: USER_ID,
      iss: ACCESS_TOKEN_ISSUER,
      aud: ACCESS_TOKEN_AUDIENCE,
      iat: NOW_S,
      exp: NOW_S + 15 * 60,
      onb: false,
    });
    expect(decodeProtectedHeader(token)).toEqual({ alg: 'EdDSA', typ: 'JWT' });
    expect(await tokens.verify(token, NOW)).toEqual(claims);
  });

  it('carries onboardingCompleted as `onb`', async () => {
    const { token } = await tokens.sign({ userId: USER_ID, onboardingCompleted: true }, NOW);
    expect((await tokens.verify(token, NOW)).onb).toBe(true);
  });

  it('is valid for 15 minutes and expired after that', async () => {
    const { token } = await tokens.sign({ userId: USER_ID, onboardingCompleted: true }, NOW);
    await expect(tokens.verify(token, at(15 * 60 - 1))).resolves.toMatchObject({ sub: USER_ID });
    await expect(tokens.verify(token, at(15 * 60))).rejects.toBeInstanceOf(errors.JWTExpired);
  });

  it('rejects a token signed with another key', async () => {
    const other = new TokenService(keyPair());
    const { token } = await other.sign({ userId: USER_ID, onboardingCompleted: true }, NOW);
    await expect(tokens.verify(token, NOW)).rejects.toBeInstanceOf(
      errors.JWSSignatureVerificationFailed,
    );
  });

  it('rejects a tampered payload', async () => {
    const { token } = await tokens.sign({ userId: USER_ID, onboardingCompleted: false }, NOW);
    const [header, , signature] = token.split('.');
    const payload = Buffer.from(
      JSON.stringify({
        sub: USER_ID,
        onb: true,
        iss: ACCESS_TOKEN_ISSUER,
        aud: ACCESS_TOKEN_AUDIENCE,
        iat: NOW_S,
        exp: NOW_S + 900,
      }),
    ).toString('base64url');
    await expect(tokens.verify(`${header}.${payload}.${signature}`, NOW)).rejects.toBeInstanceOf(
      errors.JWSSignatureVerificationFailed,
    );
  });

  it('rejects a token for another audience or issuer', async () => {
    const forged = (iss: string, aud: string) =>
      new SignJWT({ onb: true })
        .setProtectedHeader({ alg: 'EdDSA' })
        .setSubject(USER_ID)
        .setIssuer(iss)
        .setAudience(aud)
        .setIssuedAt(NOW_S)
        .setExpirationTime(NOW_S + 900)
        .sign(keys.JWT_PRIVATE_KEY);
    await expect(
      tokens.verify(await forged(ACCESS_TOKEN_ISSUER, 'someone-else'), NOW),
    ).rejects.toBeInstanceOf(errors.JWTClaimValidationFailed);
    await expect(
      tokens.verify(await forged('evil', ACCESS_TOKEN_AUDIENCE), NOW),
    ).rejects.toBeInstanceOf(errors.JWTClaimValidationFailed);
  });
});
