#!/usr/bin/env node
// T058 (feature 012, SC-001, research R8): how many of the 100 keyed sentences the real analyser gets
// right, through the whole stack (gateway, conversation-svc, the model). OWNER task: it needs the
// stack with LLM_PROVIDER=gemini and a key, so it never runs in CI (no paid calls in tests).
//   1. Start the stack with the real model (`npm run dev:local`, GEMINI_API_KEY set in .env, and
//      unset in the shell: a stale Windows GEMINI_API_KEY hides the .env one).
//   2. node scripts/eval-corrections.mjs            (prints the report)
//      WRITE=1 node scripts/eval-corrections.mjs    (also writes the section of docs/metrics.md)
// The learner is in Accuracy First, so a card is shown for every mistake; a mistaken sentence is a
// hit when a card holds one of its accepted corrections (case, spaces and the final mark ignored),
// a correct sentence is a false alarm when it gets any card. Every miss is listed for a person to
// review: a different but right correction is a hit by hand.
// Spacing: TURN_DELAY_MS (default 8000) keeps to the free-tier requests per minute.
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  connect,
  login,
  registerLearner,
  sendTurn,
  setProfile,
  startSession,
} from './corrections-stack.mjs';
import {
  meetsTarget,
  renderSection,
  replaceSection,
  scoreOutcomes,
} from './eval-corrections-lib.mjs';

try {
  process.loadEnvFile('.env');
} catch {
  // no .env here: rely on the environment
}

const SET_FILE = 'apps/conversation-svc/test/fixtures/correction-set.json';
const METRICS_FILE = 'docs/metrics.md';
const TURN_DELAY_MS = Number(process.env.TURN_DELAY_MS ?? 8_000);
const RETRY_DELAY_MS = Number(process.env.RETRY_DELAY_MS ?? 20_000);
const MAX_RETRIES = Number(process.env.MAX_RETRIES ?? 2);
const PER_SESSION = Number(process.env.PER_SESSION ?? 10);
const RETRYABLE = new Set(['LLM_RATE_LIMITED', 'TIMEOUT']);

const set = JSON.parse(readFileSync(SET_FILE, 'utf8'));
const { credentials, token: firstToken } = await registerLearner({
  prefix: 'eval-corrections',
  correctionMode: 'accuracy_first',
});

let token = firstToken;
let socket = null;
let sessionId = null;
let sessionLevel = null;
let inSession = 0;

/** A new conversation when the level changes or the current one is long (the partner's replies grow). */
async function ensureSession(level) {
  if (socket && sessionLevel === level && inSession < PER_SESSION) return;
  socket?.disconnect();
  token = await login(credentials);
  await setProfile(token, { cefrLevel: level });
  sessionId = (await startSession(token)).id;
  socket = await connect(token, sessionId);
  sessionLevel = level;
  inSession = 0;
}

async function ask(item) {
  await ensureSession(item.level);
  let last = { failed: 'UNKNOWN' };
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const turn = await sendTurn(socket, sessionId, item.sentence);
    inSession += 1;
    if (turn.ok) return { cards: turn.cards };
    last = { failed: turn.errorCode ?? 'UNKNOWN' };
    if (!RETRYABLE.has(last.failed)) break;
    await sleep(RETRY_DELAY_MS);
  }
  return last;
}

const outcomes = [];
for (const [index, item] of set.sentences.entries()) {
  outcomes.push(await ask(item));
  const cards = outcomes[index].cards?.length ?? 0;
  console.log(
    `${String(index + 1).padStart(3)}/${set.sentences.length} ${item.kind.padEnd(8)} ${cards} card(s) ${outcomes[index].failed ?? ''}`,
  );
  await sleep(TURN_DELAY_MS);
}
socket?.disconnect();

const report = scoreOutcomes(set, outcomes);
const section = renderSection(report, {
  date: new Date().toISOString().slice(0, 10),
  model: process.env.LLM_MODEL_ANALYSIS || process.env.LLM_MODEL_CHAT || 'the configured model',
});
console.log(`\n${section}`);
console.log(`SC-001: ${meetsTarget(report) ? 'MET' : 'NOT MET'}`);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ report, outcomes }, null, 2));
if (process.env.WRITE === '1') {
  writeFileSync(METRICS_FILE, replaceSection(readFileSync(METRICS_FILE, 'utf8'), section));
  console.log(`written to ${METRICS_FILE}`);
}
process.exit(meetsTarget(report) ? 0 : 1);
