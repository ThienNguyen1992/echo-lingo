#!/usr/bin/env node
// T059 (feature 012, SC-003): is the partner's reply slower because of the analysis, and do the cards come
// in time? It sends 10 mistaken messages in Accuracy First and measures, from sending, the first
// reply words and the corrections event. Run it twice on the local stack with the real model and
// compare (OWNER, needs a key):
//   1. node scripts/measure-corrections.mjs                      → with-analysis.json (OUT=...)
//   2. restart conversation-svc with CORRECTION_ANALYSIS_TIMEOUT_MS=1 (the analysis is cut at once),
//      then LABEL=baseline OUT=baseline.json node scripts/measure-corrections.mjs
//   3. node scripts/measure-corrections.mjs --compare with-analysis.json baseline.json
//      (add WRITE=1 to put the section into docs/metrics.md)
// A stale Windows GEMINI_API_KEY hides the .env one: run with it unset.
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { connect, registerLearner, sendTurn, startSession } from './corrections-stack.mjs';
import { replaceSection } from './eval-corrections-lib.mjs';
import { judgeSc003, renderTimingSection, summariseRun } from './measure-corrections-lib.mjs';

const MESSAGES = [
  'Yesterday I go to the market with my mom.',
  'I am very interesting in music.',
  "She don't like coffee.",
  'I have been to Da Lat last summer.',
  'My brother is more taller than me.',
  'I am living in Ho Chi Minh City since 2015.',
  'Can you explain me how to cook pho?',
  "I didn't went to school today.",
  'There is many people in my class.',
  'I look forward to meet you.',
];
const TURN_DELAY_MS = Number(process.env.TURN_DELAY_MS ?? 6_000);
const MODEL =
  process.env.LLM_MODEL_ANALYSIS || process.env.LLM_MODEL_CHAT || 'the configured model';

async function compare(withFile, baselineFile) {
  const withAnalysis = JSON.parse(readFileSync(withFile, 'utf8')).summary;
  const baseline = JSON.parse(readFileSync(baselineFile, 'utf8')).summary;
  const section = renderTimingSection(withAnalysis, baseline, {
    date: new Date().toISOString().slice(0, 10),
    model: MODEL,
  });
  console.log(section);
  const verdict = judgeSc003(withAnalysis, baseline);
  console.log(`SC-003: ${verdict.gapOk && verdict.cardsOk ? 'MET' : 'NOT MET'}`);
  if (process.env.WRITE === '1') {
    writeFileSync(
      'docs/metrics.md',
      replaceSection(readFileSync('docs/metrics.md', 'utf8'), section),
    );
    console.log('written to docs/metrics.md');
  }
}

async function measure() {
  const { token } = await registerLearner({
    prefix: 'measure-corrections',
    correctionMode: 'accuracy_first',
  });
  const session = await startSession(token);
  const socket = await connect(token, session.id);
  const turns = [];
  for (const [index, text] of MESSAGES.entries()) {
    const result = await sendTurn(socket, session.id, text);
    turns.push(result);
    console.log(
      `${index + 1}/${MESSAGES.length} first word ${result.firstWordMs} ms, cards ${result.cardsMs} ms ${result.errorCode ?? ''}`,
    );
    await sleep(TURN_DELAY_MS);
  }
  socket.disconnect();
  const summary = summariseRun(turns);
  console.log(JSON.stringify(summary, null, 2));
  if (process.env.OUT)
    writeFileSync(
      process.env.OUT,
      JSON.stringify({ label: process.env.LABEL ?? 'with-analysis', summary, turns }, null, 2),
    );
}

if (process.argv[2] === '--compare') await compare(process.argv[3], process.argv[4]);
else await measure();
