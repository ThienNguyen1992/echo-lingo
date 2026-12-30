// Feature 012: what the scripts that talk to the running stack share (eval, timing and smoke).
// The stack is reached only through the gateway, like the browser (GATEWAY_URL, default :4000).
import { randomUUID } from 'node:crypto';

import { io } from 'socket.io-client';

import { deleteAtExit } from './test-accounts.mjs';

export const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';

export async function api(method, path, token, body) {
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

/** A throw-away learner, deleted when the script ends; the level and mode go in the profile like the Settings page does. */
export async function registerLearner({ prefix, cefrLevel = 'B1', correctionMode = 'balanced' }) {
  const credentials = {
    email: `${prefix}-${randomUUID()}@example.com`,
    password: 'measure-password-123',
  };
  const res = await api('POST', '/api/auth/register', undefined, credentials);
  if (res.status !== 201 || !res.json?.accessToken)
    throw new Error(`register failed: ${res.status}`);
  deleteAtExit({ ...credentials, token: res.json.accessToken });
  await setProfile(res.json.accessToken, { cefrLevel, correctionMode });
  return { credentials, token: res.json.accessToken };
}

/** A fresh access token: they last 15 minutes and a long run takes longer. */
export async function login(credentials) {
  const res = await api('POST', '/api/auth/login', undefined, credentials);
  if (res.status !== 200 || !res.json?.accessToken) throw new Error(`login failed: ${res.status}`);
  return res.json.accessToken;
}

export async function setProfile(token, changes) {
  const res = await api('PATCH', '/api/users/me', token, changes);
  if (res.status !== 200) throw new Error(`profile update failed: ${res.status}`);
}

export async function startSession(token) {
  const res = await api('POST', '/api/sessions', token, { mode: 'free' });
  if (res.status !== 201 || !res.json?.id) {
    throw new Error(`start session failed: ${res.json?.code ?? res.status}`);
  }
  return res.json;
}

/** Resolves with the first payload of `event`, rejects after `ms`. */
export function once(socket, event, ms = 15_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} in ${ms} ms`)), ms);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

export async function connect(token, sessionId) {
  const socket = io(`${GATEWAY}/conversation`, { auth: { token }, transports: ['websocket'] });
  await once(socket, 'connect', 10_000);
  const joined = await socket.emitWithAck('session:join', { sessionId });
  if (!joined?.ok) throw new Error('could not join the session room');
  return socket;
}

/**
 * Sends one typed turn and waits for the end of the reply. Answers the times (ms since sending)
 * of the first reply words and of the corrections event, the cards, and the error code if any.
 */
export function sendTurn(socket, sessionId, text, timeoutMs = 40_000) {
  return streamReply(socket, () => socket.emit('turn:text', { sessionId, text }), timeoutMs);
}

/** Feature 006: the learner watched a card's video; the partner's follow-up question streams back. */
export function sendWatched(socket, sessionId, messageId, videoId, timeoutMs = 40_000) {
  return streamReply(
    socket,
    () => socket.emit('video:watched', { sessionId, messageId, videoId, voice: false }),
    timeoutMs,
  );
}

/** Starts a reply with `start` and collects its events up to `reply:done` (or an error). */
function streamReply(socket, start, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const out = {
      ok: false,
      errorCode: null,
      firstWordMs: null,
      cardsMs: null,
      doneMs: null,
      cards: [],
      hiddenCount: 0,
      // Feature 006: the stored partner message (its `videoOffer`) and the video cards of the turn.
      message: null,
      videosMs: null,
      videos: [],
      images: [],
    };
    const finish = (extra) => {
      clearTimeout(timer);
      for (const [event, handler] of handlers) socket.off(event, handler);
      resolve({ ...out, ...extra });
    };
    const timer = setTimeout(() => finish({ errorCode: 'TIMEOUT' }), timeoutMs);
    const handlers = [
      ['reply:delta', () => (out.firstWordMs ??= Date.now() - started)],
      [
        'reply:corrections',
        (payload) => {
          out.cardsMs ??= Date.now() - started;
          out.cards.push(...(payload.cards ?? []));
          out.hiddenCount = payload.hiddenCount ?? 0;
        },
      ],
      [
        'reply:videos',
        (payload) => {
          out.videosMs ??= Date.now() - started;
          out.videos.push(...(payload.cards ?? []));
        },
      ],
      ['reply:images', (payload) => out.images.push(...(payload.cards ?? []))],
      [
        'reply:done',
        (payload) =>
          finish({ ok: true, doneMs: Date.now() - started, message: payload?.message ?? null }),
      ],
      ['reply:error', (payload) => finish({ errorCode: payload?.code ?? 'REPLY_ERROR' })],
      ['error', (payload) => finish({ errorCode: payload?.code ?? 'ERROR' })],
    ];
    for (const [event, handler] of handlers) socket.on(event, handler);
    start();
  });
}
