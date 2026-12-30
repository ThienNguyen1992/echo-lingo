#!/usr/bin/env node
// Feature 003 on the running stack (T082): create a conversation → talk over the socket → Stop →
// end → it shows in History → exactly one `session.ended` reaches a temporary queue.
// Needs the gateway (GATEWAY_URL, default http://localhost:4000) and RabbitMQ (RABBITMQ_URL, which
// is not published to the host: CI runs this inside the compose network). The stack uses the fake
// model (LLM_PROVIDER=fake). Run it before smoke-auth.mjs: the registration here is one call and
// the sign-in limit stays untouched.
//   docker run --rm --network echo-lingo-backend -v "$PWD:/repo" -w /repo \
//     -e GATEWAY_URL=http://api-gateway:4000 -e RABBITMQ_URL=amqp://… node:24-trixie-slim \
//     node scripts/smoke-conversation.mjs
import { randomUUID } from 'node:crypto';

import amqp from 'amqplib';
import { io } from 'socket.io-client';

import { deleteAtExit } from './test-accounts.mjs';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const RABBITMQ_URL = process.env.RABBITMQ_URL;
const EXCHANGE = 'english.events';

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

/** Resolves with the first payload of `event`, rejects after `ms`. */
function once(socket, event, ms = 15_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} in ${ms} ms`)), ms);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

if (!RABBITMQ_URL) throw new Error('RABBITMQ_URL is required');

// A temporary queue on the events exchange, gone with the connection.
const connection = await amqp.connect(RABBITMQ_URL);
const channel = await connection.createChannel();
const { queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true });
await channel.bindQueue(queue, EXCHANGE, 'session.ended');
const ended = [];
await channel.consume(queue, (msg) => {
  if (!msg) return;
  ended.push(JSON.parse(msg.content.toString()));
  channel.ack(msg);
});

const credentials = {
  email: `smoke-conv-${randomUUID()}@example.com`,
  password: 'smoke-password-123',
};
const reg = await api('POST', '/api/auth/register', undefined, credentials);
const token = reg.json?.accessToken;
deleteAtExit({ ...credentials, token });
check(reg.status === 201 && typeof token === 'string', 'register → access token');

const created = await api('POST', '/api/sessions', token, { mode: 'free' });
const sessionId = created.json?.id;
check(created.status === 201 && typeof sessionId === 'string', 'start a free-talk session → 201');
check(created.json?.messages?.length === 1, 'the partner opens the conversation');

const socket = io(`${GATEWAY}/conversation`, {
  auth: { token },
  transports: ['websocket'],
});
await once(socket, 'connect');
const joined = await socket.emitWithAck('session:join', { sessionId });
check(joined?.ok === true, 'join the session room over the socket');

// A normal turn: the reply streams in pieces, then completes and is stored.
const deltas = [];
socket.on('reply:delta', ({ text }) => deltas.push(text));
const done = once(socket, 'reply:done');
socket.emit('turn:text', { sessionId, text: 'Hello Sam, how are you?' });
const reply = await done.catch(() => undefined);
check(reply?.state === 'complete', 'a reply completes', `got ${reply?.state}`);
check(deltas.length > 1, 'the reply arrived in pieces', `${deltas.length} pieces`);
check(reply?.message?.author === 'partner', 'the finished reply is the stored message');

// Stop: a slow reply is cut short and kept as a stopped message.
deltas.length = 0;
const stopped = once(socket, 'reply:done');
socket.emit('turn:text', { sessionId, text: 'Tell me a long story' });
await new Promise((resolve) => setTimeout(resolve, 600));
socket.emit('turn:cancel', { sessionId });
const cut = await stopped.catch(() => undefined);
check(cut?.state === 'stopped', 'Stop ends the reply as stopped', `got ${cut?.state}`);

// End: the summary comes back and the conversation is read-only.
const summary = once(socket, 'session:ended');
socket.emit('session:end', { sessionId });
const result = await summary.catch(() => undefined);
check(
  result?.turnCount === 1,
  'end → session:ended with the turn count',
  `got ${result?.turnCount}`,
);
socket.disconnect();

// History and reopening.
const list = await api('GET', '/api/sessions', token);
const row = list.json?.items?.find((s) => s.id === sessionId);
check(
  row?.status === 'ended' && row?.turnCount === 1,
  'History lists it as ended with 1 turn (a stopped reply does not count)',
);
const detail = await api('GET', `/api/sessions/${sessionId}`, token);
const states = (detail.json?.messages ?? []).map((m) => `${m.author}:${m.state}`);
check(
  states.join(',') ===
    'partner:complete,learner:complete,partner:complete,learner:complete,partner:stopped',
  'reopening shows every message in order, the stopped one included',
  states.join(','),
);

// The outbox relay publishes session.ended once, with the right payload.
for (let i = 0; i < 80 && ended.length === 0; i++) {
  await new Promise((resolve) => setTimeout(resolve, 250));
}
await new Promise((resolve) => setTimeout(resolve, 1_500)); // time for a (wrong) second one
console.log(
  `received on the temporary queue: ${ended.length} message(s)`,
  JSON.stringify(ended).slice(0, 400),
);
const events = ended.filter((e) => e.payload?.sessionId === sessionId);
check(events.length === 1, 'exactly one session.ended event', `got ${events.length}`);
check(
  events[0]?.type === 'session.ended' && events[0]?.payload?.turnCount === 1,
  'the event carries the session and its turn count',
);

await connection.close();
if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('conversation smoke test passed');
