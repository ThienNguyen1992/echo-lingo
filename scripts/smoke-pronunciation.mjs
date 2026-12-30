#!/usr/bin/env node
// Feature 008 on the running stack (T077): the practice lists and pairs, one scored attempt and the learner's
// progress, all through the gateway. Needs the fake scoring engine (no model in CI):
//   ASSESSOR_ENGINE=fake docker compose up -d --wait && node scripts/smoke-pronunciation.mjs
import { randomUUID } from 'node:crypto';

import { deleteAtExit } from './test-accounts.mjs';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const PROGRESS_WAIT_MS = 10_000;

let failures = 0;

function check(ok, label, extra = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures += 1;
}

async function call(method, path, token, body) {
  const form = body instanceof FormData;
  const res = await fetch(new URL(path, GATEWAY), {
    method,
    headers: {
      origin: ORIGIN,
      ...(body && !form ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? (form ? body : JSON.stringify(body)) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => undefined) };
}

async function registerLearner(prefix) {
  const credentials = {
    email: `${prefix}-${randomUUID()}@example.com`,
    password: 'smoke-password-123',
  };
  const reg = await call('POST', '/api/auth/register', undefined, credentials);
  const token = reg.json?.accessToken;
  deleteAtExit({ ...credentials, token });
  check(reg.status === 201 && typeof token === 'string', `${prefix}: register -> access token`);
  return token;
}

/** A 1.5 s mono 16 kHz WAV with a soft tone: enough for the fake engine to call it a usable take. */
function toneWav() {
  const rate = 16_000;
  const samples = Math.round(rate * 1.5);
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i += 1) {
    buffer.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
  }
  return buffer;
}

async function checkGroup(token, id) {
  const path = `/api/pronunciation/practice/sentences?category=${encodeURIComponent(id)}`;
  const sentences = await call('GET', path, token);
  const items = sentences.json?.items ?? [];
  const inRange = sentences.status === 200 && items.length >= 5 && items.length <= 8;
  check(inRange, `${id}: 5-8 sentences`, `${items.length}`);
  return items[0]?.id;
}

async function checkLists(token) {
  const categories = await call('GET', '/api/pronunciation/practice/categories', token);
  const groups = categories.json?.items ?? [];
  check(
    categories.status === 200 && groups.length >= 8,
    'at least 8 sound groups',
    `${groups.length}`,
  );
  const firstIds = [];
  for (const { id } of groups) firstIds.push(await checkGroup(token, id));
  return firstIds.find(Boolean);
}

async function checkPairs(token) {
  const pairs = await call('GET', '/api/pronunciation/practice/pairs', token);
  const items = pairs.json?.items ?? [];
  const groups = new Set(items.map((pair) => pair.category));
  check(
    pairs.status === 200 && items.length >= 20 && groups.size >= 6,
    'at least 20 minimal pairs over at least 6 groups',
    `${items.length} pairs, ${groups.size} groups`,
  );
}

async function scoreOnce(token, sentenceId) {
  const form = new FormData();
  form.append('audio', new Blob([toneWav()], { type: 'audio/wav' }), 'take.wav');
  form.append('sentenceId', sentenceId);
  const scored = await call('POST', '/api/pronunciation/assess', token, form);
  check(
    scored.status === 200 &&
      scored.json?.quality === 'ok' &&
      typeof scored.json?.overall === 'number',
    'a small WAV is scored (quality ok)',
    `status ${scored.status}`,
  );
  return scored.json;
}

async function waitForAttempts(token, wanted) {
  const deadline = Date.now() + PROGRESS_WAIT_MS;
  let last;
  while (Date.now() < deadline) {
    last = await call('GET', '/api/users/me/pronunciation-progress', token);
    if (last.json?.today?.attempts >= wanted) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return last;
}

const learner = await registerLearner('pron-a');
const other = await registerLearner('pron-b');
const sentenceId = await checkLists(learner);
await checkPairs(learner);
const scored = await scoreOnce(learner, sentenceId);

const mine = await waitForAttempts(learner, 1);
check(
  mine.status === 200 && mine.json?.today?.attempts === 1,
  'progress shows 1 attempt within 10 s',
);
check(
  Math.round(mine.json?.today?.average ?? -1) === Math.round(scored?.overall ?? -2),
  "today's average is the attempt's overall score",
);
check(mine.json?.groups?.length === 1, 'the group has its latest score');

const theirs = await call('GET', '/api/users/me/pronunciation-progress', other);
check(
  theirs.status === 200 && theirs.json?.today?.attempts === 0 && theirs.json?.groups?.length === 0,
  'a second learner sees none of it',
);
const anonymous = await call('GET', '/api/users/me/pronunciation-progress');
check(anonymous.status === 401, 'progress needs a signed-in learner', `${anonymous.status}`);

console.log(failures === 0 ? '\nPronunciation smoke test passed' : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
