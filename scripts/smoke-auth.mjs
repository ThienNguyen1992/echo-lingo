#!/usr/bin/env node
// Feature 002 checkpoints on the running stack, through the api-gateway:
// US1 register → sign in → wrong password → demo learner; US2 refresh rotates → sign out;
// US5 protected routes need a token, x-user-id cannot be spoofed, 6th login a minute → 429;
// US3 level + goals complete onboarding and re-issue the token; US4 preferences and password;
// US6 Google start redirects with the el_oidc cookie (the callback itself is tested in user-svc
// with a mock provider; it also counts towards the login limit, so it is not called here).
// Run after `docker compose up -d --wait` (the 429 check needs a fresh minute):
//   npm run smoke:auth
// Reads DEMO_EMAIL / DEMO_PASSWORD from the environment (CI exports them from .env).
import { randomUUID } from 'node:crypto';

import { deleteAtExit } from './test-accounts.mjs';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';

let failures = 0;
function check(ok, label, extra = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures += 1;
}

async function post(path, body, sendCookie) {
  const res = await fetch(new URL(path, GATEWAY), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      ...(sendCookie ? { cookie: sendCookie.split(';')[0] } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => undefined);
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('el_rt=')) ?? '';
  return { status: res.status, json, cookie };
}

async function get(path, headers = {}) {
  const res = await fetch(new URL(path, GATEWAY), { headers });
  return { status: res.status, json: await res.json().catch(() => undefined) };
}

const email = `smoke-${randomUUID()}@example.com`;
const password = 'smoke-password-123';

const reg = await post('/api/auth/register', { email, password });
const account = { email, password, token: reg.json?.accessToken };
deleteAtExit(account);
check(reg.status === 201, 'register → 201', `got ${reg.status}`);
check(typeof reg.json?.accessToken === 'string', 'register returns an access token');
check(reg.json?.user?.profile?.onboardingCompleted === false, 'new learner is not onboarded yet');
check(
  /HttpOnly/.test(reg.cookie) && /Path=\/api\/auth/.test(reg.cookie),
  'el_rt cookie set by the gateway',
);

const again = await post('/api/auth/register', { email: email.toUpperCase(), password });
check(
  again.status === 409 && again.json?.code === 'EMAIL_TAKEN',
  'same email again → 409 EMAIL_TAKEN',
);

const login = await post('/api/auth/login', { email, password });
check(login.status === 200 && login.json?.user?.email === email, 'login → 200');

const wrong = await post('/api/auth/login', { email, password: 'wrong-password' });
const unknown = await post('/api/auth/login', {
  email: `nobody-${randomUUID()}@example.com`,
  password,
});
check(
  wrong.status === 401 && wrong.json?.code === 'INVALID_CREDENTIALS',
  'wrong password → 401 INVALID_CREDENTIALS',
);
check(
  unknown.status === 401 && unknown.json?.message === wrong.json?.message,
  'unknown email → the same 401',
);

// User Story 2: a reload refreshes the session; sign-out kills it.
const refreshed = await post('/api/auth/refresh', undefined, login.cookie);
check(
  refreshed.status === 200 && refreshed.cookie && refreshed.cookie !== login.cookie,
  'refresh → 200 with a rotated el_rt',
  `got ${refreshed.status}`,
);
const out = await post('/api/auth/logout', undefined, refreshed.cookie);
check(out.status === 204, 'logout → 204', `got ${out.status}`);
const dead = await post('/api/auth/refresh', undefined, refreshed.cookie);
check(dead.status === 401, 'refresh after logout → 401', `got ${dead.status}`);

// User Story 5: only the token says who you are.
const anonymous = await get('/api/users/me');
check(
  anonymous.status === 401 && anonymous.json?.code === 'UNAUTHENTICATED',
  'GET /api/users/me without a token → 401 UNAUTHENTICATED',
  `got ${anonymous.status}`,
);
const forged = await get('/api/users/me', { authorization: 'Bearer not-a-real-token' });
check(forged.status === 401, 'GET /api/users/me with a forged token → 401', `got ${forged.status}`);
const me = await get('/api/users/me', {
  authorization: `Bearer ${login.json?.accessToken}`,
  'x-user-id': randomUUID(),
});
check(
  me.status === 200 && me.json?.email === email,
  'GET /api/users/me → own account, a spoofed x-user-id is ignored',
  `got ${me.status}`,
);

// User Story 3: level + goals complete onboarding; the new token says onb=true.
const onboard = await fetch(new URL('/api/users/me', GATEWAY), {
  method: 'PATCH',
  headers: {
    'content-type': 'application/json',
    authorization: `Bearer ${login.json?.accessToken}`,
  },
  body: JSON.stringify({ cefrLevel: 'B1', goals: ['travel'] }),
});
const onboarded = await onboard.json().catch(() => undefined);
const renewed = onboard.headers.get('x-access-token') ?? '';
const onb = renewed
  ? JSON.parse(Buffer.from(renewed.split('.')[1] ?? '', 'base64url').toString()).onb
  : undefined;
check(
  onboard.status === 200 && onboarded?.profile?.onboardingCompleted === true && onb === true,
  'PATCH /api/users/me level + goals → onboarded, new token with onb=true',
  `got ${onboard.status}`,
);

// User Story 4: preferences persist; a new password works and keeps this session.
const bearer = { authorization: `Bearer ${login.json?.accessToken}` };
const prefs = await fetch(new URL('/api/users/me', GATEWAY), {
  method: 'PATCH',
  headers: { 'content-type': 'application/json', ...bearer },
  body: JSON.stringify({ saveRecordings: false, speechRate: 'slow', preferredVoice: 'am_michael' }),
});
const reread = await get('/api/users/me', bearer);
check(
  prefs.status === 200 &&
    reread.json?.profile?.saveRecordings === false &&
    reread.json?.profile?.speechRate === 'slow',
  'PATCH preferences → kept (recordings off, slow speech)',
  `got ${prefs.status}`,
);
const newPassword = 'smoke-new-password-456';
const setPw = await fetch(new URL('/api/users/me/password', GATEWAY), {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...bearer },
  body: JSON.stringify({ newPassword, confirmPassword: newPassword }),
});
if (setPw.status === 204) account.password = newPassword;
check(setPw.status === 204, 'POST /api/users/me/password → 204', `got ${setPw.status}`);
const relogin = await post('/api/auth/login', { email, password: newPassword });
check(relogin.status === 200, 'login with the new password → 200', `got ${relogin.status}`);

// US6: no Google account in CI. With network, start goes to Google; without, the web callback page
// explains GOOGLE_UNAVAILABLE. Either way: a redirect, no token, and the el_oidc cookie when sent on.
const start = await fetch(new URL('/api/auth/google/start?returnTo=%2Ftalk', GATEWAY), {
  redirect: 'manual',
});
const startTarget = start.headers.get('location') ?? '';
const oidcCookie = start.headers.getSetCookie().find((c) => c.startsWith('el_oidc=')) ?? '';
check(
  start.status === 302 &&
    ((startTarget.startsWith('https://accounts.google.com/') &&
      /Path=\/api\/auth\/google/i.test(oidcCookie)) ||
      startTarget.startsWith(`${ORIGIN}/auth/callback?error=GOOGLE_UNAVAILABLE`)),
  'GET /api/auth/google/start → 302 to Google with el_oidc (or GOOGLE_UNAVAILABLE)',
  `got ${start.status} ${startTarget.split('?')[0]}`,
);

const { DEMO_EMAIL, DEMO_PASSWORD } = process.env;
if (DEMO_EMAIL && DEMO_PASSWORD) {
  const demo = await post('/api/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD });
  check(
    demo.status === 200 && demo.json?.user?.profile?.onboardingCompleted === true,
    'demo learner signs in, already onboarded',
    `got ${demo.status}`,
  );
} else {
  console.log('skip demo learner (DEMO_EMAIL / DEMO_PASSWORD not set)');
}

// Last: logins so far this minute = 4 (+1 demo); the stricter limit allows 5 per client IP.
let limited;
for (let i = 0; i < 6 && !limited; i++) {
  const res = await post('/api/auth/login', { email, password });
  if (res.status === 429) limited = res;
}
check(
  limited?.json?.code === 'RATE_LIMITED',
  'too many logins in a minute → 429 RATE_LIMITED',
  limited ? '' : 'never limited',
);

if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('auth smoke test passed');
