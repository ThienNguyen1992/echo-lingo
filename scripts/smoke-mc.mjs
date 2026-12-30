#!/usr/bin/env node
// Feature 009 trên stack đang chạy (T036): tạo phiên 5 phút → kiểm tra plan → bỏ qua khởi động qua
// REST → lượt host sớm bị từ chối 409/MC_NOT_DUE → yêu cầu không có lengthMin mặc định 10 phút.
//   LLM_PROVIDER=fake docker compose up -d --wait && node scripts/smoke-mc.mjs
import { randomUUID } from 'node:crypto';

import { io } from 'socket.io-client';

import { deleteAtExit } from './test-accounts.mjs';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';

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
  return { status: res.status, json: await res.json().catch(() => undefined) };
}

function once(socket, event, ms = 15_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} in ${ms} ms`)), ms);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function checkEarlyHostTurn(token, sessionId) {
  const internal = await api('POST', `/api/sessions/${sessionId}/turns/host`, token, {});
  check(internal.status === 404, 'turns/host stays internal-only through gateway → 404');

  const socket = io(`${GATEWAY}/conversation`, { auth: { token }, transports: ['websocket'] });
  await once(socket, 'connect');
  const joined = await socket.emitWithAck('session:join', { sessionId });
  check(joined?.ok === true, 'join guided session over socket');
  const errPromise = once(socket, 'error');
  socket.emit('mc:advance', { sessionId, action: 'host_turn' });
  const err = await errPromise.catch(() => undefined);
  check(err?.code === 'MC_NOT_DUE', 'early host turn is refused with MC_NOT_DUE', err?.code);
  socket.disconnect();
}

const credentials = {
  email: `smoke-mc-${randomUUID()}@example.com`,
  password: 'smoke-password-123',
};
const reg = await api('POST', '/api/auth/register', undefined, credentials);
const token = reg.json?.accessToken;
deleteAtExit({ ...credentials, token });
check(reg.status === 201 && typeof token === 'string', 'register → access token');

const fiveMin = await api('POST', '/api/sessions', token, { mode: 'free', lengthMin: 5 });
const sessionId = fiveMin.json?.id;
check(fiveMin.status === 201 && typeof sessionId === 'string', 'create 5-minute session → 201');
check(
  fiveMin.json?.plan?.lengthMin === 5 &&
    fiveMin.json?.plan?.stage === 'greeting' &&
    fiveMin.json?.plan?.role === 'partner',
  'create answer carries 5-minute plan in greeting stage',
);

const detail = await api('GET', `/api/sessions/${sessionId}`, token);
check(
  detail.status === 200 && detail.json?.plan?.lengthMin === 5,
  'GET /api/sessions/:id has plan',
);

const skipped = await api('POST', `/api/sessions/${sessionId}/mc/skip-warmup`, token);
check(
  skipped.status === 200 && skipped.json?.plan?.warmupSkipped === true,
  'POST skip-warmup marks warmupSkipped=true',
);
const skippedAgain = await api('POST', `/api/sessions/${sessionId}/mc/skip-warmup`, token);
check(
  skippedAgain.status === 200 && skippedAgain.json?.plan?.warmupSkipped === true,
  'repeating skip-warmup stays idempotent → 200',
);

await checkEarlyHostTurn(token, sessionId);

const fallback = await api('POST', '/api/sessions', token, { mode: 'free' });
check(
  fallback.status === 201 && fallback.json?.plan?.lengthMin === 10,
  'request without lengthMin defaults to 10 minutes',
);

const invalid = await api('POST', '/api/sessions', token, { mode: 'free', lengthMin: 7 });
check(
  invalid.status === 400 && invalid.json?.code === 'VALIDATION_FAILED',
  'invalid lengthMin is refused → 400 VALIDATION_FAILED',
);

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('mc guided session smoke test passed');
