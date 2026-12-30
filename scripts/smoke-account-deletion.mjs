#!/usr/bin/env node
// Feature 015 on the running stack (T014): confirm -> delete -> old token refused -> sign-in refused
// -> the e-mail can be used again -> another learner is untouched -> the delete limit.
//   docker compose up -d --wait && node scripts/smoke-account-deletion.mjs
import { randomUUID } from 'node:crypto';

import { deleteAtExit } from './test-accounts.mjs';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const PASSWORD = 'smoke-password-123';

let failures = 0;

function check(ok, label, extra = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures += 1;
}

async function api(method, path, token, body) {
  const res = await fetch(new URL(path, GATEWAY), {
    method,
    headers: {
      origin: ORIGIN,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: res.status,
    json: await res.json().catch(() => undefined),
    setCookie: res.headers.get('set-cookie') ?? '',
  };
}

async function register(email) {
  const res = await api('POST', '/api/auth/register', undefined, { email, password: PASSWORD });
  check(res.status === 201 && typeof res.json?.accessToken === 'string', `register ${email}`);
  deleteAtExit({ email, password: PASSWORD, token: res.json?.accessToken });
  return res.json?.accessToken;
}

/** The marker reaches the gateway through RabbitMQ a moment after the 204: wait for it. */
async function waitForRefusal(token, ms = 15_000) {
  const until = Date.now() + ms;
  for (;;) {
    const res = await api('GET', '/api/users/me', token);
    if (res.status === 401) return true;
    if (Date.now() > until) return false;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

async function testRefusals(token) {
  const wrong = await api('DELETE', '/api/users/me', token, { password: 'not-the-password' });
  check(
    wrong.status === 403 && wrong.json?.code === 'ACCOUNT_CONFIRMATION_INVALID',
    'wrong password -> 403 ACCOUNT_CONFIRMATION_INVALID',
  );
  const both = await api('DELETE', '/api/users/me', token, {
    password: PASSWORD,
    confirmEmail: 'a@b.vn',
  });
  check(both.status === 400 && both.json?.code === 'VALIDATION_FAILED', 'both fields -> 400');
  const anonymous = await api('DELETE', '/api/users/me', undefined, { password: PASSWORD });
  check(anonymous.status === 401, 'no token -> 401');
  const still = await api('GET', '/api/users/me', token);
  check(still.status === 200, 'after the refusals the account still works');
}

async function testDeletion(token, email) {
  const done = await api('DELETE', '/api/users/me', token, { password: PASSWORD });
  check(done.status === 204, 'right password -> 204');
  check(
    /el_rt=;|el_rt=\s*;|Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(done.setCookie),
    'cookie cleared',
  );
  check(await waitForRefusal(token), 'the old access token is refused (401)');
  const login = await api('POST', '/api/auth/login', undefined, { email, password: PASSWORD });
  check(login.status === 401, 'signing in with the deleted account fails (401)');
  const again = await api('POST', '/api/auth/register', undefined, { email, password: PASSWORD });
  deleteAtExit({ email, password: PASSWORD, token: again.json?.accessToken });
  check(again.status === 201, 'the e-mail can be registered again (201)');
}

async function testLimit() {
  // Four DELETE calls were made so far from this address; the fifth passes, the sixth is limited.
  const fifth = await api('DELETE', '/api/users/me', undefined, { password: PASSWORD });
  const sixth = await api('DELETE', '/api/users/me', undefined, { password: PASSWORD });
  check(
    fifth.status === 401 && sixth.status === 429,
    'the sixth delete in a minute -> 429',
    `${fifth.status}, ${sixth.status}`,
  );
}

const email = `smoke-delete-${randomUUID()}@example.com`;
const token = await register(email);
const otherEmail = `smoke-keep-${randomUUID()}@example.com`;
const otherToken = await register(otherEmail);
const session = await api('POST', '/api/sessions', token, { mode: 'free' });
check(session.status === 201, 'the learner has a conversation');
const otherSession = await api('POST', '/api/sessions', otherToken, { mode: 'free' });
check(otherSession.status === 201, 'another learner has a conversation');

await testRefusals(token);
await testDeletion(token, email);

const stillOther = await api('GET', '/api/users/me', otherToken);
check(stillOther.status === 200, 'another learner is untouched (me)');
const keptSession = await api('GET', `/api/sessions/${otherSession.json?.id}`, otherToken);
check(keptSession.status === 200, 'another learner is untouched (conversation)');
await testLimit();

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('account deletion smoke test passed');
