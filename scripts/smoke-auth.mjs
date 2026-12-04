#!/usr/bin/env node
// Feature 002 checkpoints on the running stack, through the api-gateway:
// US1 register → sign in → wrong password → demo learner; US2 refresh rotates → sign out. Run after `docker compose up -d --wait`:
//   npm run smoke:auth
// Reads DEMO_EMAIL / DEMO_PASSWORD from the environment (CI exports them from .env).
import { randomUUID } from 'node:crypto';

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

const email = `smoke-${randomUUID()}@example.com`;
const password = 'smoke-password-123';

const reg = await post('/api/auth/register', { email, password });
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

if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('auth smoke test passed');
