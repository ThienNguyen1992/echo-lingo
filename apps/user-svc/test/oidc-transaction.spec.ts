import {
  openOidcTransaction,
  relativeReturnTo,
  sealOidcTransaction,
} from '../src/auth/google/oidc-transaction.cookie';
import type { OidcTransaction } from '../src/auth/google/oidc-transaction.cookie';

// T055 (FR-021, SC-011): the signed `el_oidc` cookie that binds a callback to its sign-in.

const SECRET = 's'.repeat(32);
const NOW = new Date('2026-12-05T10:00:00Z');
const transaction: OidcTransaction = {
  state: 'state-'.padEnd(43, 'a'),
  nonce: 'nonce-'.padEnd(43, 'b'),
  codeVerifier: 'v'.repeat(43),
  returnTo: '/talk?topic=travel',
  exp: NOW.getTime() / 1000 + 600,
};

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return 'no error';
};

describe('el_oidc transaction cookie', () => {
  it('opens a cookie it sealed, for the same state', () => {
    const cookie = sealOidcTransaction(transaction, SECRET);
    expect(openOidcTransaction(cookie, transaction.state, SECRET, NOW)).toEqual(transaction);
  });

  it('refuses a tampered payload or signature', () => {
    const [payload, signature] = sealOidcTransaction(transaction, SECRET).split('.');
    const changed = Buffer.from(JSON.stringify({ ...transaction, returnTo: '/settings' })).toString(
      'base64url',
    );
    expect(
      codeOf(() => openOidcTransaction(`${changed}.${signature}`, transaction.state, SECRET, NOW)),
    ).toBe('OIDC_STATE_INVALID');
    expect(
      codeOf(() => openOidcTransaction(`${payload}.AAAA`, transaction.state, SECRET, NOW)),
    ).toBe('OIDC_STATE_INVALID');
    const otherSecret = sealOidcTransaction(transaction, 'o'.repeat(32));
    expect(codeOf(() => openOidcTransaction(otherSecret, transaction.state, SECRET, NOW))).toBe(
      'OIDC_STATE_INVALID',
    );
  });

  it('refuses a missing or malformed cookie', () => {
    for (const cookie of [undefined, '', 'abc', 'a.b.c']) {
      expect(codeOf(() => openOidcTransaction(cookie, transaction.state, SECRET, NOW))).toBe(
        'OIDC_STATE_INVALID',
      );
    }
  });

  it('refuses an expired transaction (10 minutes)', () => {
    const cookie = sealOidcTransaction(transaction, SECRET);
    const later = new Date(NOW.getTime() + 600_000);
    expect(codeOf(() => openOidcTransaction(cookie, transaction.state, SECRET, later))).toBe(
      'OIDC_STATE_INVALID',
    );
  });

  it('refuses a callback whose state belongs to another sign-in', () => {
    const cookie = sealOidcTransaction(transaction, SECRET);
    for (const state of ['other'.padEnd(43, 'x'), undefined, ['a', 'b']]) {
      expect(codeOf(() => openOidcTransaction(cookie, state, SECRET, NOW))).toBe(
        'OIDC_STATE_INVALID',
      );
    }
  });

  it('keeps only relative returnTo paths (open-redirect guard)', () => {
    expect(relativeReturnTo('/talk')).toBe('/talk');
    expect(relativeReturnTo('/history?page=2#top')).toBe('/history?page=2#top');
    for (const bad of [
      'https://evil.example/x',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      'talk',
      '/x\ny',
      ['/talk'],
      undefined,
    ]) {
      expect(relativeReturnTo(bad)).toBeUndefined();
    }
    expect(() =>
      sealOidcTransaction({ ...transaction, returnTo: 'https://evil.example' }, SECRET),
    ).toThrow();
  });
});
