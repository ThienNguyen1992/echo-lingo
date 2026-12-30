#!/usr/bin/env node
// T083 (feature 003): measures the real partner on the running stack, through the gateway.
//   SC-002  time from sending a message to the first words of the reply (target: 3 s, 9 of 10 turns)
//   SC-004  sentences per reply (≤ 3) and replies ending with a question
//   SC-005  the E prompts: does the reply contain the corrected form, and no lecture words
//   SC-006  the L prompts: words per sentence and long words, A2 against C1
// It signs up one throw-away learner per level, sends the 20 scripted messages of docs/metrics.md in
// one conversation each, and prints a JSON report (also to OUT=<file>). The checks that need a
// reader (is the recast natural? is the tone friendly?) stay manual: read the replies in the report.
// Start the stack with LLM_PROVIDER=gemini first (see docs/metrics.md), then:
//   node scripts/measure-conversation.mjs
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { io } from 'socket.io-client';

import { deleteAtExit } from './test-accounts.mjs';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const LEVELS = (process.env.LEVELS ?? 'A2,C1').split(',');
const DELAY_MS = Number(process.env.DELAY_MS ?? 1500);

/** [id, message, regex the reply should match (the corrected form)] */
const E = [
  ['E01', 'Yesterday I go to the market with my mom.', /\bwent\b/i],
  ['E02', 'I am very interesting in music.', /\binterested\b/i],
  ['E03', "She don't like coffee.", /\bdoesn['’]t\b|\bdoes not\b/i],
  ['E04', 'I have been to Da Lat last summer.', /\bwent\b|\bwas\b/i],
  ['E05', 'My brother is more taller than me.', /\btaller\b/i],
  ['E06', 'I am living in Ho Chi Minh City since 2015.', /\bhave lived\b|\bhave been living\b/i],
  ['E07', 'Can you explain me how to cook pho?', /explain to me|explain how/i],
  ['E08', "I didn't went to school today.", /didn['’]t go|did not go/i],
  ['E09', 'There is many people in my class.', /\bthere are\b/i],
  ['E10', 'I look forward to meet you.', /\bmeeting\b/i],
];
const L = [
  ['L01', 'What do you usually do at the weekend?'],
  ['L02', 'Tell me about your favourite food.'],
  ['L03', 'I want to travel next year. Where should I go?'],
  ['L04', 'What do you think about social media?'],
  ['L05', 'I started learning to play the guitar.'],
  ['L06', 'Do you like living in a big city?'],
  ['L07', 'My job is very stressful these days.'],
  ['L08', 'What was the best film you watched recently?'],
  ['L09', 'Is it better to study alone or with friends?'],
  ['L10', 'How do you relax after a long day?'],
];
const LECTURE = /\b(mistake|wrong|incorrect|error|grammar|grammatical|correct form)\b/i;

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

function once(socket, event, ms = 60_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} in ${ms} ms`)), ms);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

const sentencesOf = (text) => text.split(/(?<=[.!?])\s+/).filter((s) => /\w/.test(s));
const wordsOf = (text) => text.match(/[A-Za-z’']+/g) ?? [];

function metrics(reply) {
  const sentences = sentencesOf(reply);
  const words = wordsOf(reply);
  return {
    sentences: sentences.length,
    endsWithQuestion: /\?["')\]]*\s*$/.test(reply.trim()),
    wordsPerSentence: sentences.length ? +(words.length / sentences.length).toFixed(1) : 0,
    // No word list is bundled: "long words" (8+ letters) stand in for uncommon words.
    longWords: words.filter((w) => w.replace(/['’]/g, '').length >= 8).length,
  };
}

/** A throw-away learner at `level`; returns the access token that says so. */
async function signUp(level) {
  const credentials = {
    email: `measure-${level.toLowerCase()}-${randomUUID()}@example.com`,
    password: `measure-${randomUUID()}`,
  };
  const reg = await api('POST', '/api/auth/register', undefined, credentials);
  const token = reg.json?.accessToken;
  if (!token) throw new Error(`register failed: ${reg.status}`);
  deleteAtExit({ ...credentials, token });
  const patch = await fetch(new URL('/api/users/me', GATEWAY), {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ cefrLevel: level, goals: ['everyday_conversation'] }),
  });
  if (!patch.ok) throw new Error(`level update failed: ${patch.status}`);
  return patch.headers.get('x-access-token') ?? token;
}

/** A new conversation, joined over the socket. */
async function openChat(token) {
  const created = await api('POST', '/api/sessions', token, { mode: 'free' });
  const sessionId = created.json?.id;
  if (!sessionId) throw new Error(`session failed: ${created.status}`);
  const socket = io(`${GATEWAY}/conversation`, { auth: { token }, transports: ['websocket'] });
  await once(socket, 'connect');
  const joined = await socket.emitWithAck('session:join', { sessionId });
  if (!joined?.ok) throw new Error('join failed');
  return { socket, sessionId, opener: created.json?.messages?.[0]?.content ?? '' };
}

/** One turn: the learner message, the time to the first words, the finished reply. */
async function turn(socket, sessionId, text) {
  const sent = performance.now();
  let firstMs = null;
  const onDelta = () => {
    firstMs ??= performance.now() - sent;
  };
  socket.on('reply:delta', onDelta);
  const done = once(socket, 'reply:done').catch(() => undefined);
  const failed = once(socket, 'error')
    .then((error) => ({ error }))
    .catch(() => undefined);
  socket.emit('turn:text', { sessionId, text });
  const result = (await Promise.race([done, failed])) ?? {};
  socket.removeAllListeners('reply:done');
  socket.removeAllListeners('error');
  socket.off('reply:delta', onDelta);
  const reply = result.message?.content ?? '';
  return {
    reply,
    state: result.state ?? 'error',
    error: result.error?.code,
    firstWordsMs: firstMs === null ? null : Math.round(firstMs),
    totalMs: Math.round(performance.now() - sent),
  };
}

async function runLevel(level) {
  const { socket, sessionId, opener } = await openChat(await signUp(level));
  const rows = [];
  for (const [id, learner, expected] of [...E, ...L.map(([i, t]) => [i, t, null])]) {
    const result = await turn(socket, sessionId, learner);
    const checks = expected
      ? { recast: expected.test(result.reply), lecture: LECTURE.test(result.reply) }
      : {};
    rows.push({ id, level, learner, ...result, ...metrics(result.reply), ...checks });
    // Pause between messages (DELAY_MS): the gateway allows 30 a minute, a free Gemini key far fewer.
    await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  }
  socket.disconnect();
  return { level, sessionId, opener, rows };
}

const report = { date: new Date().toISOString(), gateway: GATEWAY, levels: [] };
for (const level of LEVELS) {
  console.error(`running ${level}…`);
  report.levels.push(await runLevel(level));
}

const rows = report.levels.flatMap((l) => l.rows);
const ok = rows.filter((r) => r.state === 'complete');
const first = ok
  .map((r) => r.firstWordsMs)
  .filter((n) => n !== null)
  .sort((a, b) => a - b);
const pct = (n, d) => (d ? +((100 * n) / d).toFixed(1) : null);
const eRows = ok.filter((r) => r.id.startsWith('E'));
const avg = (xs) => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : null);
const lPairs = L.map(([id]) => {
  const at = (lv) => ok.find((r) => r.id === id && r.level === lv);
  return { id, a2: at('A2'), c1: at('C1') };
}).filter((p) => p.a2 && p.c1);

report.summary = {
  replies: rows.length,
  completed: ok.length,
  failed: rows
    .filter((r) => r.state !== 'complete')
    .map((r) => `${r.level} ${r.id}: ${r.state} ${r.error ?? ''}`),
  sc002: {
    turns: first.length,
    within3s: first.filter((ms) => ms <= 3_000).length,
    pctWithin3s: pct(first.filter((ms) => ms <= 3_000).length, first.length),
    medianMs: first[Math.floor(first.length / 2)] ?? null,
    p90Ms: first[Math.floor(first.length * 0.9)] ?? null,
    maxMs: first.at(-1) ?? null,
  },
  sc004: {
    atMost3Sentences: ok.filter((r) => r.sentences <= 3).length,
    pctAtMost3: pct(ok.filter((r) => r.sentences <= 3).length, ok.length),
    endWithQuestion: ok.filter((r) => r.endsWithQuestion).length,
    pctQuestion: pct(ok.filter((r) => r.endsWithQuestion).length, ok.length),
  },
  sc005: {
    eReplies: eRows.length,
    withCorrectedForm: eRows.filter((r) => r.recast).length,
    pctRecast: pct(eRows.filter((r) => r.recast).length, eRows.length),
    withLectureWord: eRows.filter((r) => r.lecture).length,
  },
  sc006: {
    pairs: lPairs.length,
    a2ShorterSentencesAndFewerLongWords: lPairs.filter(
      (p) => p.a2.wordsPerSentence < p.c1.wordsPerSentence && p.a2.longWords < p.c1.longWords,
    ).length,
    a2ShorterSentences: lPairs.filter((p) => p.a2.wordsPerSentence < p.c1.wordsPerSentence).length,
    avgWordsPerSentence: {
      A2: avg(lPairs.map((p) => p.a2.wordsPerSentence)),
      C1: avg(lPairs.map((p) => p.c1.wordsPerSentence)),
    },
  },
};

const out = JSON.stringify(report, null, 2);
if (process.env.OUT) writeFileSync(process.env.OUT, out);
console.log(out);
process.exit(0);
