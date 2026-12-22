// T040: which screens need a session and where visitors go. `npm test --workspace=web`
// (Node runs the TypeScript module directly: route-guard.ts has no imports).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  PROTECTED_PREFIXES,
  afterSignInPath,
  isProtectedPath,
  loginRedirectPath,
  onboardingRedirect,
  safeReturnTo,
  sessionHintCookie,
} from './route-guard.ts';

describe('isProtectedPath', () => {
  it('protects the learner screens and their sub-pages', () => {
    for (const path of ['/dashboard', '/talk', '/talk/abc', '/settings', '/onboarding']) {
      assert.equal(isProtectedPath(path), true, path);
    }
  });

  it('covers every learner screen, and proxy.ts matches the same ones', () => {
    const listed = PROTECTED_PREFIXES.map((prefix) => prefix.slice(1)).sort();
    const screens = readdirSync(new URL('../app/(routes)/', import.meta.url), {
      withFileTypes: true,
    });
    assert.deepEqual(
      listed,
      screens
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort(),
    );
    const proxy = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
    assert.deepEqual(/:section\(([^)]+)\)/.exec(proxy)?.[1].split('|').sort(), listed);
  });

  it('keeps the home, sign-in, sign-up and status pages public', () => {
    for (const path of ['/', '/login', '/register', '/status', '/dashboards', '/talking']) {
      assert.equal(isProtectedPath(path), false, path);
    }
  });
});

describe('loginRedirectPath / safeReturnTo', () => {
  it('sends a visitor to /login and back to the page they wanted', () => {
    const target = loginRedirectPath('/talk/abc', '?topic=1');
    assert.equal(target, '/login?returnTo=%2Ftalk%2Fabc%3Ftopic%3D1');
    const returnTo = new URLSearchParams(target.split('?')[1]).get('returnTo');
    assert.equal(safeReturnTo(returnTo), '/talk/abc?topic=1');
  });

  it('never redirects off the site', () => {
    for (const value of [null, '', 'https://evil.test', '//evil.test', '/\\evil.test', 'talk']) {
      assert.equal(safeReturnTo(value), '/dashboard', String(value));
    }
  });
});

describe('sessionHintCookie', () => {
  it('writes a non-secret hint for 7 days, Secure on https only', () => {
    assert.equal(
      sessionHintCookie(true, false),
      'el_session=1; Max-Age=604800; Path=/; SameSite=Lax',
    );
    assert.match(sessionHintCookie(true, true), /; Secure$/);
  });

  it('removes it on sign-out', () => {
    assert.equal(sessionHintCookie(false, false), 'el_session=; Max-Age=0; Path=/; SameSite=Lax');
  });
});

describe('onboarding gate (T045)', () => {
  it('sends a learner who is not onboarded to /onboarding from every learner screen', () => {
    for (const path of ['/dashboard', '/talk', '/settings']) {
      assert.equal(onboardingRedirect(path, false), '/onboarding', path);
    }
    assert.equal(onboardingRedirect('/onboarding', false), null);
  });

  it('lets an onboarded learner through and out of /onboarding', () => {
    assert.equal(onboardingRedirect('/talk', true), null);
    assert.equal(onboardingRedirect('/onboarding', true), '/dashboard');
  });

  it('after sign-in: onboarding first, else the page they wanted', () => {
    assert.equal(afterSignInPath(false, '/talk'), '/onboarding');
    assert.equal(afterSignInPath(true, '/talk'), '/talk');
    assert.equal(afterSignInPath(true, 'https://evil.test'), '/dashboard');
  });
});
