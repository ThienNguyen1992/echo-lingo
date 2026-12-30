#!/usr/bin/env node
// How often the second reading of an explanation is right, on 32 keyed replies (real model, no stack).
//   npm run build --workspace=conversation-svc && node scripts/eval-explanations.mjs
// The model comes from .env (LLM_PROVIDER, LLM_MODEL_ANALYSIS…) or from the shell, which wins.
// DELAY_MS (default 0) spaces the calls of a free key.
import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

process.loadEnvFile('.env');
const DIST = '../apps/conversation-svc/dist';
const load = createRequire(import.meta.url);
const { Logger } = load('@nestjs/common');
const { createStructuredLlm } = load(`${DIST}/llm/llm.module.js`);
const { ExplanationChecker } = load(`${DIST}/explanations/explanation-checker.js`);
const { PromptBundle } = load(`${DIST}/prompts/prompt-bundle.js`);
Logger.overrideLogger(['error']);

const { items } = JSON.parse(
  readFileSync('apps/conversation-svc/test/fixtures/explanation-set.json', 'utf8'),
);
const config = {
  ...process.env,
  LLM_REQUEST_TIMEOUT_MS: 8000,
  LLM_MAX_RETRIES: 0,
  TOPIC_GENERATION_TIMEOUT_MS: 10_000,
  CORRECTION_ANALYSIS_TIMEOUT_MS: 4000,
};
// A call that failed (busy model, too late) is no verdict: it is counted apart and tried once more.
const model = createStructuredLlm(config);
let answered = false;
const watched = {
  generateObject: async (request, signal) => {
    const answer = await model.generateObject(request, signal);
    answered = true;
    return answer;
  },
};
const checker = new ExplanationChecker(watched, PromptBundle.load(), config);
const pause = () => sleep(Number(process.env.DELAY_MS ?? 0));

/** One verdict, or null when the model gave none in two tries. */
async function check(learner, reply) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    answered = false;
    const started = Date.now();
    const correction = await checker.correctionFor(learner, reply, new AbortController().signal);
    const ms = Date.now() - started;
    await pause();
    if (answered) return { correction, ms };
  }
  return null;
}

let caught = 0;
let falseAlarms = 0;
const unanswered = { wrong: 0, right: 0 };
const times = [];
for (const { learner, reply, wrong } of items) {
  const verdict = await check(learner, reply);
  if (!verdict) {
    unanswered[wrong ? 'wrong' : 'right'] += 1;
    console.log(`none ${reply.slice(0, 70)}`);
    continue;
  }
  const { correction, ms } = verdict;
  times.push(ms);
  if (correction && wrong) caught += 1;
  if (correction && !wrong) falseAlarms += 1;
  const mark = Boolean(correction) === wrong ? 'ok  ' : 'MISS';
  console.log(
    `${mark} ${wrong ? 'wrong' : 'right'} | ${reply.slice(0, 70)}\n       -> ${correction ?? '-'}`,
  );
}
const bad = items.filter((item) => item.wrong).length;
times.sort((a, b) => a - b);
console.log(`\nwrong explanations corrected: ${caught} of ${bad - unanswered.wrong}`);
console.log(
  `right explanations "corrected": ${falseAlarms} of ${items.length - bad - unanswered.right}`,
);
console.log(`no verdict: ${unanswered.wrong + unanswered.right}`);
console.log(`time: median ${times[Math.floor(times.length / 2)]} ms, slowest ${times.at(-1)} ms`);
