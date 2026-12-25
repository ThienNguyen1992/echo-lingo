#!/usr/bin/env node
// T059 (feature 006, SC-005): how long from the learner's "yes" to the video cards, for a topic that
// was never searched and for one that was (10 tries each). The wish and the agreement are typed
// into new conversations through the gateway, like scripts/measure-corrections.mjs.
// With the fake model and the fake searcher it checks the plumbing; the figures for the report are
// the owner's run with the real model and the real key (OWNER, needs both):
//   1. Start the stack with LLM_PROVIDER=gemini, GEMINI_API_KEY and YOUTUBE_API_KEY in .env (and
//      GEMINI_API_KEY unset in the shell: a stale Windows one hides the .env one).
//   2. node scripts/measure-videos.mjs            (prints the figures)
//      WRITE=1 node scripts/measure-videos.mjs    (also writes the section of docs/metrics.md)
// One search costs 101 units of the day: 10 new topics are 1,010 units. TRIES, TURN_DELAY_MS and
// SOURCE (a label for the report, default "the configured searcher") can be set.
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { connect, registerLearner, sendTurn, startSession } from './corrections-stack.mjs';
import { replaceSection } from './eval-corrections-lib.mjs';
import { judgeSc005, renderTimingSection, summariseTries } from './measure-videos-lib.mjs';

try {
  process.loadEnvFile('.env');
} catch {
  // no .env here: rely on the environment
}

const TRIES = Number(process.env.TRIES ?? 10);
const TURN_DELAY_MS = Number(process.env.TURN_DELAY_MS ?? 6_000);
const FRESH_LIMIT_MS = 3_000;
const CACHED_LIMIT_MS = 1_000;
const MODEL = process.env.LLM_MODEL_CHAT || 'the configured model';
const SOURCE = process.env.SOURCE ?? 'the configured searcher';
// Real topics a learner might ask for; the run id keeps them new for the cache on every run.
const SUBJECTS = [
  'how sushi is made',
  'how airplanes fly',
  'a traditional tea ceremony',
  'the northern lights',
  'how bread is baked',
  'learning to play the guitar',
  'how glass is made',
  'sumo wrestling',
  'how volcanoes erupt',
  'street food in Bangkok',
  'how to tie a tie',
  'the life of a honey bee',
];

const { token } = await registerLearner({ prefix: 'measure-videos' });

/** A wish and a "yes" in a new conversation; answers the time to the cards. */
async function oneTry(topic) {
  const session = await startSession(token);
  const socket = await connect(token, session.id);
  try {
    const offer = await sendTurn(socket, session.id, `Can you show me a video about ${topic}?`);
    if (!offer.ok || !offer.message?.videoOffer) return { ok: false, videosMs: null };
    await sleep(TURN_DELAY_MS);
    const agreed = await sendTurn(socket, session.id, 'Yes, please.');
    return { ok: agreed.ok, videosMs: agreed.videosMs };
  } finally {
    socket.disconnect();
  }
}

async function series(label, topics, limitMs) {
  const tries = [];
  for (const [index, topic] of topics.entries()) {
    const result = await oneTry(topic);
    tries.push(result);
    console.log(
      `${label} ${index + 1}/${topics.length} ${result.videosMs ?? 'no cards'} ms (${topic})`,
    );
    await sleep(TURN_DELAY_MS);
  }
  return summariseTries(tries, limitMs);
}

const runId = Date.now().toString(36);
const freshTopics = Array.from(
  { length: TRIES },
  (_, i) => `${SUBJECTS[i % SUBJECTS.length]} (${runId}-${i})`,
);
const fresh = await series('new   ', freshTopics, FRESH_LIMIT_MS);
const cached = await series('cached', freshTopics, CACHED_LIMIT_MS); // the same topics, now stored

const section = renderTimingSection(fresh, cached, {
  date: new Date().toISOString().slice(0, 10),
  model: MODEL,
  source: SOURCE,
});
console.log(`\n${section}`);
const verdict = judgeSc005(fresh, cached);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ fresh, cached }, null, 2));
if (process.env.WRITE === '1') {
  writeFileSync(
    'docs/metrics.md',
    replaceSection(readFileSync('docs/metrics.md', 'utf8'), section),
  );
  console.log('written to docs/metrics.md');
}
process.exit(verdict.freshOk && verdict.cachedOk ? 0 : 1);
