#!/usr/bin/env node
// Evaluation (docs/evaluation.md, SW-5 and UX-3): many learners at once, and cutting the partner short.
//   node scripts/measure-load.mjs              typed turns; USERS=1,10,25,50 at the same time
//   MODE=speech node scripts/measure-load.mjs  spoken turns; the clip is read by the stack's own voice
//   MODE=stop node scripts/measure-load.mjs    turn:cancel while the partner speaks -> end of the reply
// Use a stack of its own with LLM_PROVIDER=fake (a free key allows 15 requests a minute), and for `speech`
// TTS_CACHE_ENTRIES=0. All learners come from one address: raise RATE_LIMIT_PER_MINUTE of the gateway.
import { setTimeout as sleep } from 'node:timers/promises';

import {
  connect,
  GATEWAY,
  once,
  registerLearner,
  sendTurn,
  startSession,
} from './corrections-stack.mjs';
import { percentile } from './measure-topics-lib.mjs';

const MODE = process.env.MODE ?? 'typed';
const USERS = (process.env.USERS ?? (MODE === 'speech' ? '1,2,4,8' : '1,10,25,50')).split(',');
const TURNS = Number(process.env.TURNS ?? 4);
/** A learner reads the reply and types: between half and one and a half times this long. */
const THINK_MS = Number(process.env.THINK_MS ?? 4_000);
const SENTENCE = 'I usually wake up at seven and drink a cup of tea.';

async function join() {
  const { token } = await registerLearner({ prefix: 'measure-load' });
  const { id } = await startSession(token);
  return { id, token, socket: await connect(token, id) };
}

async function readAloud(token) {
  const res = await fetch(new URL('/api/speech/tts', GATEWAY), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ text: SENTENCE, voice: 'af_heart', speed: 'normal' }),
  });
  if (!res.ok) throw new Error(`tts failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** One spoken turn: ms until the learner's words and until the first sound of the reply. */
async function speak({ id, socket }, audio) {
  const started = Date.now();
  const since = () => Date.now() - started;
  const done = once(socket, 'reply:done', 60_000).then(() => true);
  const words = once(socket, 'turn:transcript', 60_000).then(since);
  const sound = once(socket, 'reply:audio', 60_000).then(since);
  socket.emit('turn:audio', { sessionId: id, audio, mime: 'audio/ogg' });
  const [transcriptMs, firstMs, ok] = await Promise.all(
    [words, sound, done].map((step) => step.catch(() => null)),
  );
  return { ok: ok === true && firstMs !== null, transcriptMs, firstMs };
}

async function type({ id, socket }) {
  const turn = await sendTurn(socket, id, 'I went to the market with my mom today.');
  return { ok: turn.ok, firstMs: turn.firstWordMs, error: turn.errorCode };
}

const show = (values) => {
  const known = values.filter((v) => typeof v === 'number');
  return `median ${percentile(known, 0.5)} ms, p95 ${percentile(known, 0.95)} ms`;
};

async function level(count) {
  const learners = [];
  for (let i = 0; i < count; i++) learners.push(await join());
  const audio = MODE === 'speech' ? await readAloud(learners[0].token) : null;
  const turns = await Promise.all(
    learners.map(async (learner) => {
      const own = [];
      for (let i = 0; i < TURNS; i++) {
        await sleep(THINK_MS * (0.5 + Math.random()));
        own.push(await (audio ? speak(learner, audio) : type(learner)));
      }
      learner.socket.disconnect();
      return own;
    }),
  );
  const all = turns.flat();
  const failed = all.filter(({ ok }) => !ok);
  const errors = [...new Set(failed.map(({ error }) => error))].join(' ');
  console.log(
    `${count} learners, ${all.length} turns: failed ${failed.length} ${errors}| first ${audio ? 'sound' : 'words'} ${show(all.map((t) => t.firstMs))}` +
      (audio ? ` | transcript ${show(all.map((t) => t.transcriptMs))}` : ''),
  );
}

async function stop() {
  const { id, socket } = await join();
  const times = [];
  let late = 0;
  for (let i = 0; i < TURNS; i++) {
    const spoken = once(socket, 'reply:audio', 60_000);
    socket.emit('turn:text', { sessionId: id, text: 'Please tell me a long story.' });
    await spoken;
    const count = () => (late += 1);
    const done = once(socket, 'reply:done', 60_000);
    const started = Date.now();
    socket.emit('turn:cancel', { sessionId: id });
    const { state } = await done;
    times.push(Date.now() - started);
    socket.on('reply:audio', count);
    await sleep(THINK_MS);
    socket.off('reply:audio', count);
    console.log(`${times.at(-1)} ms ${state}`);
  }
  socket.disconnect();
  console.log(
    `stop -> end of the reply: ${show(times)}, slowest ${Math.max(...times)} ms; sounds after it: ${late}`,
  );
}

if (MODE === 'stop') await stop();
else for (const count of USERS) await level(Number(count));
