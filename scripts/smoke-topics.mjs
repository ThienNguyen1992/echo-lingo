#!/usr/bin/env node
// Feature 005 on the running stack (T071): library start -> target word tick (`vocab:used`) ->
// own topic draft -> create -> start -> My topics -> delete -> 404 privacy check for another learner.
// Runs with `LLM_PROVIDER=fake` through the gateway:
//   docker compose up -d --wait && node scripts/smoke-topics.mjs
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

async function registerLearner(prefix) {
  const credentials = {
    email: `${prefix}-${randomUUID()}@example.com`,
    password: 'smoke-password-123',
  };
  const reg = await api('POST', '/api/auth/register', undefined, credentials);
  const token = reg.json?.accessToken;
  deleteAtExit({ ...credentials, token });
  check(reg.status === 201 && typeof token === 'string', `${prefix}: register -> access token`);
  return token;
}

async function pickLibraryTopic(token) {
  const lib = await api('GET', '/api/topics', token);
  const firstId = lib.json?.items?.[0]?.id;
  check(lib.status === 200 && Boolean(firstId), 'library lists topics');
  const detail = await api('GET', `/api/topics/${firstId}`, token);
  const firstWord = detail.json?.targetWords?.[0]?.text;
  check(detail.status === 200 && Boolean(firstWord), 'topic detail has target words');
  return { firstId, firstWord };
}

async function openLibrarySession(token) {
  const { firstId, firstWord } = await pickLibraryTopic(token);
  const session = await api('POST', '/api/sessions', token, { mode: 'topic', topicId: firstId });
  const sessionId = session.json?.id;
  check(session.status === 201 && Boolean(sessionId), 'start library topic session');
  return { sessionId, firstWord };
}

async function testLibraryVocabTick(token) {
  const { sessionId, firstWord } = await openLibrarySession(token);
  const socket = io(`${GATEWAY}/conversation`, { auth: { token }, transports: ['websocket'] });
  await once(socket, 'connect');
  const joined = await socket.emitWithAck('session:join', { sessionId });
  check(joined?.ok === true, 'join topic session room');

  const vocabPromise = once(socket, 'vocab:used');
  const donePromise = once(socket, 'reply:done');
  socket.emit('turn:text', { sessionId, text: `I would like to practise ${firstWord} today.` });
  const [vocab, reply] = await Promise.all([
    vocabPromise.catch(() => undefined),
    donePromise.catch(() => undefined),
  ]);
  const hasWord = Array.isArray(vocab?.words) && vocab.words.includes(firstWord);
  check(hasWord, 'turn with target word emits vocab:used', firstWord);
  check(reply?.state === 'complete', 'topic partner reply completes');
  socket.disconnect();
}

async function createAndStartOwnTopic(tokenA) {
  const draftRes = await api('POST', '/api/topics/drafts', tokenA, {
    request: 'returning a broken phone to the shop',
    level: 'B1',
  });
  check(draftRes.status === 200 && typeof draftRes.json?.title === 'string', 'generate own draft');

  const createRes = await api('POST', '/api/topics', tokenA, draftRes.json);
  const ownId = createRes.json?.id;
  check(createRes.status === 201 && typeof ownId === 'string', 'save own topic');

  const customSession = await api('POST', '/api/sessions', tokenA, {
    mode: 'custom',
    topicId: ownId,
  });
  const customSessionId = customSession.json?.id;
  check(customSession.status === 201 && typeof customSessionId === 'string', 'start own topic');
  return { ownId, customSessionId, draft: draftRes.json };
}

async function testOwnTopicLifecycle(tokenA, tokenB) {
  const { ownId, customSessionId, draft } = await createAndStartOwnTopic(tokenA);
  const mine = await api('GET', '/api/topics/mine', tokenA);
  const listed = Boolean(mine.json?.items?.some((item) => item.id === ownId));
  check(mine.status === 200 && listed, 'own topic appears in My topics');

  await testPrivacy404(tokenB, ownId, draft);

  const del = await api('DELETE', `/api/topics/${ownId}`, tokenA);
  check(del.status === 204, 'owner deletes own topic -> 204');
  const afterDel = await api('GET', `/api/topics/${ownId}`, tokenA);
  check(afterDel.status === 404, 'deleted topic returns 404');
  const oldSession = await api('GET', `/api/sessions/${customSessionId}`, tokenA);
  const kept = oldSession.status === 200 && Boolean(oldSession.json?.topic);
  check(kept, 'old session keeps snapshot');
}

// The PATCH body must be a valid topic, or the body check answers 400 before ownership is checked.
async function testPrivacy404(tokenB, ownId, draft) {
  const g = await api('GET', `/api/topics/${ownId}`, tokenB);
  const p = await api('PATCH', `/api/topics/${ownId}`, tokenB, {
    ...draft,
    title: 'Changed by someone else',
  });
  const d = await api('DELETE', `/api/topics/${ownId}`, tokenB);
  const s = await api('POST', '/api/sessions', tokenB, { mode: 'custom', topicId: ownId });
  check(
    g.status === 404 && p.status === 404 && d.status === 404 && s.status === 404,
    'another learner receives 404 on get/patch/delete/start',
  );
}

const tokenA = await registerLearner('smoke-topics-a');
const tokenB = await registerLearner('smoke-topics-b');
await testLibraryVocabTick(tokenA);
await testOwnTopicLifecycle(tokenA, tokenB);

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('topics smoke test passed');
