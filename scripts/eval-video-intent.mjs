#!/usr/bin/env node
// T058 (feature 006, SC-001, research R9): does the real model offer a video for the sentences that
// want one, and only for those? Each of the 30 labelled sentences goes into a NEW conversation
// through the whole stack (gateway, conversation-svc, the model); an offer is the stored
// `videoOffer` of the partner's reply. OWNER task: it needs the stack with LLM_PROVIDER=gemini and
// a key, so it never runs in CI (no paid calls in tests). No video is searched: only offers are
// made, the learner never says "yes".
//   1. Start the stack with the real model (`npm run dev:local`, GEMINI_API_KEY set in .env, and
//      unset in the shell: a stale Windows GEMINI_API_KEY hides the .env one).
//   2. node scripts/eval-video-intent.mjs            (prints the report)
//      WRITE=1 node scripts/eval-video-intent.mjs    (also writes the section of docs/metrics.md)
// Spacing: TURN_DELAY_MS (default 8000) keeps to the free-tier requests per minute.
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { connect, login, registerLearner, sendTurn, startSession } from './corrections-stack.mjs';
import { replaceSection } from './eval-corrections-lib.mjs';
import { meetsTarget, renderSection, scoreIntent } from './eval-video-intent-lib.mjs';

try {
  process.loadEnvFile('.env');
} catch {
  // no .env here: rely on the environment
}

const SET_FILE = 'apps/conversation-svc/test/fixtures/video-intent-set.json';
const METRICS_FILE = 'docs/metrics.md';
const TURN_DELAY_MS = Number(process.env.TURN_DELAY_MS ?? 8_000);
const RETRY_DELAY_MS = Number(process.env.RETRY_DELAY_MS ?? 20_000);
const MAX_RETRIES = Number(process.env.MAX_RETRIES ?? 2);
const RETRYABLE = new Set(['LLM_RATE_LIMITED', 'TIMEOUT']);

const set = JSON.parse(readFileSync(SET_FILE, 'utf8'));
const { credentials } = await registerLearner({ prefix: 'eval-video-intent' });

/** One sentence in a new conversation (a fresh token: a long run outlives the 15-minute one). */
async function ask(item) {
  let last = { failed: 'UNKNOWN' };
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const token = await login(credentials);
    const session = await startSession(token);
    const socket = await connect(token, session.id);
    const turn = await sendTurn(socket, session.id, item.sentence);
    socket.disconnect();
    if (turn.ok) return { offered: Boolean(turn.message?.videoOffer) };
    last = { failed: turn.errorCode ?? 'UNKNOWN' };
    if (!RETRYABLE.has(last.failed)) break;
    await sleep(RETRY_DELAY_MS);
  }
  return last;
}

const outcomes = [];
for (const [index, item] of set.sentences.entries()) {
  outcomes.push(await ask(item));
  const outcome = outcomes[index];
  console.log(
    `${String(index + 1).padStart(2)}/${set.sentences.length} ${item.kind.padEnd(8)} wants=${String(item.wants).padEnd(5)} ${outcome.failed ?? (outcome.offered ? 'offer' : 'no offer')}`,
  );
  await sleep(TURN_DELAY_MS);
}

const report = scoreIntent(set, outcomes);
const section = renderSection(report, {
  date: new Date().toISOString().slice(0, 10),
  model: process.env.LLM_MODEL_CHAT || 'the configured model',
});
console.log(`\n${section}`);
console.log(`SC-001: ${meetsTarget(report) ? 'MET' : 'NOT MET'}`);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ report, outcomes }, null, 2));
if (process.env.WRITE === '1') {
  writeFileSync(METRICS_FILE, replaceSection(readFileSync(METRICS_FILE, 'utf8'), section));
  console.log(`written to ${METRICS_FILE}`);
}
process.exit(meetsTarget(report) ? 0 : 1);
