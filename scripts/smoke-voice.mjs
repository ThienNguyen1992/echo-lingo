#!/usr/bin/env node
// Feature 004 on the running stack (T099): a spoken turn → transcript → spoken reply → replay of the
// reply → the learner's own recording kept and played → "delete all my recordings". The stack runs
// with the fake engines (STT_ENGINE=fake TTS_ENGINE=fake) and the fake model (LLM_PROVIDER=fake), so
// the checks do not depend on a model download or a key. It uses only the gateway.
//   STT_ENGINE=fake TTS_ENGINE=fake docker compose up -d --wait && node scripts/smoke-voice.mjs
// Run it before smoke-auth.mjs (one registration here; the sign-in limit stays untouched).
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
  return { status: res.status, json: await res.json().catch(() => undefined), res };
}

/** Resolves with the first payload of `event`, rejects after `ms`. */
function once(socket, event, ms = 20_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} in ${ms} ms`)), ms);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

/** One second of 16 kHz mono 16-bit PCM WAV: a quiet tone (sound) or zeros (silence). */
function wav(silent) {
  const rate = 16_000;
  const samples = Buffer.alloc(rate * 2);
  if (!silent) {
    for (let i = 0; i < rate; i++) {
      samples.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), i * 2);
    }
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + samples.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}

const credentials = {
  email: `smoke-voice-${randomUUID()}@example.com`,
  password: 'smoke-password-123',
};
const reg = await api('POST', '/api/auth/register', undefined, credentials);
const token = reg.json?.accessToken;
deleteAtExit({ ...credentials, token });
check(reg.status === 201 && typeof token === 'string', 'register → access token');

const saved = await api('PATCH', '/api/users/me', token, { saveRecordings: true });
check(
  saved.status === 200 && saved.json?.profile?.saveRecordings === true,
  'turn recording storage on',
);

const created = await api('POST', '/api/sessions', token, { mode: 'free' });
const sessionId = created.json?.id;
check(created.status === 201 && typeof sessionId === 'string', 'start a free-talk session');

const socket = io(`${GATEWAY}/conversation`, { auth: { token }, transports: ['websocket'] });
await once(socket, 'connect');
const joined = await socket.emitWithAck('session:join', { sessionId });
check(joined?.ok === true, 'join the session room');

// A spoken turn: transcript first, then the reply in pieces with audio, then done.
const sentences = [];
const audio = [];
socket.on('reply:sentence', (s) => sentences.push(s));
socket.on('reply:audio', (a) => audio.push(a));
const transcript = once(socket, 'turn:transcript');
const done = once(socket, 'reply:done');
socket.emit('turn:audio', { sessionId, audio: wav(false), mime: 'audio/wav', voice: true });
const heard = await transcript.catch(() => undefined);
check(
  typeof heard?.text === 'string' && heard.text.length > 0,
  'the recording comes back as a transcript',
  heard?.text,
);
const reply = await done.catch(() => undefined);
check(reply?.state === 'complete', 'the spoken reply completes', `got ${reply?.state}`);
check(sentences.length > 0, 'the reply arrives sentence by sentence', `${sentences.length}`);
check(
  audio.length > 0 && audio.every((a) => a.audioBase64 === null || a.audioBase64.length > 0),
  'each sentence has its audio (or is marked as without audio)',
  `${audio.length} pieces`,
);
const partnerMessage = reply?.message;

// Silence: the partner asks to repeat; nothing is stored and no turn is counted.
const repeat = once(socket, 'turn:repeat');
socket.emit('turn:audio', { sessionId, audio: wav(true), mime: 'audio/wav', voice: true });
const asked = await repeat.catch(() => undefined);
check(typeof asked?.text === 'string' && asked.text.length > 0, 'silence → a request to repeat');
socket.disconnect();

// Replay of the partner's reply.
const replay = await fetch(
  new URL(`/api/sessions/${sessionId}/messages/${partnerMessage?.id}/speech`, GATEWAY),
  { headers: { origin: ORIGIN, authorization: `Bearer ${token}` } },
);
const lines = (await replay.text()).split('\n').filter(Boolean);
check(
  replay.status === 200 && lines.length > 0,
  'replay: the reply is spoken again',
  `${lines.length} lines`,
);

// The learner's own recording: kept in the background, so allow a moment.
let detail;
let own;
for (let i = 0; i < 20 && !own; i++) {
  detail = await api('GET', `/api/sessions/${sessionId}`, token);
  own = detail.json?.messages?.find((m) => m.author === 'learner' && m.hasRecording);
  if (!own) await new Promise((resolve) => setTimeout(resolve, 250));
}
check(Boolean(own), 'the learner message has a kept recording');
const played = await fetch(
  new URL(`/api/sessions/${sessionId}/messages/${own?.id}/audio`, GATEWAY),
  { headers: { origin: ORIGIN, authorization: `Bearer ${token}` } },
);
const bytes = Buffer.from(await played.arrayBuffer());
check(
  played.status === 200 && bytes.length > 44,
  'own recording plays back',
  `${bytes.length} bytes`,
);

// Delete all recordings: the sound is gone, the transcript stays.
const removed = await api('DELETE', '/api/recordings', token);
check(removed.status === 204, 'delete all my recordings → 204');
const gone = await fetch(new URL(`/api/sessions/${sessionId}/messages/${own?.id}/audio`, GATEWAY), {
  headers: { origin: ORIGIN, authorization: `Bearer ${token}` },
});
check(gone.status === 404, 'the recording is gone → 404');
detail = await api('GET', `/api/sessions/${sessionId}`, token);
const after = detail.json?.messages?.find((m) => m.id === own?.id);
check(after?.hasRecording === false && after?.content?.length > 0, 'the transcript stays');

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('voice smoke test passed');
