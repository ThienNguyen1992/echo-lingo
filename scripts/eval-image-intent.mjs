#!/usr/bin/env node
// T076 (feature 007, SC-002): sends each of the 30 labelled sentences in `image-intent-set.json`
// into a new conversation. Defaults to the fake model in-process (no API key required); pass
// `--real` (or `EVAL_REAL=1`) with the real model / running stack for owner measurement.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { connect, login, registerLearner, startSession } from './corrections-stack.mjs';
import { replaceSection } from './eval-corrections-lib.mjs';
import { meetsTarget, renderSection, scoreImageIntent } from './eval-image-intent-lib.mjs';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const SET_FILE = 'apps/conversation-svc/test/fixtures/image-intent-set.json';
const METRICS_FILE = 'docs/metrics.md';

if (existsSync('.env')) {
  try {
    process.loadEnvFile('.env');
  } catch {
    // ignore
  }
}

async function runFake(set) {
  const { FakeLlmProvider } = require('./apps/conversation-svc/dist/llm/fake-llm.provider.js');
  const { FreeTalkMode } = require('./apps/conversation-svc/dist/modes/free-talk.mode.js');
  const { PromptBuilder } = require('./apps/conversation-svc/dist/prompts/prompt-builder.js');
  const { PromptBundle } = require('./apps/conversation-svc/dist/prompts/prompt-bundle.js');
  const { NO_IMAGE_STATE } = require('./apps/conversation-svc/dist/images/image-state.js');
  const { NO_VIDEO_STATE } = require('./apps/conversation-svc/dist/videos/video-state.js');

  const llm = new FakeLlmProvider(0, 0);
  const mode = new FreeTalkMode();
  const bundle = PromptBundle.load();
  const tools = [{ name: 'show_image', description: 'Show a photo', parameters: {} }];
  const outcomes = [];

  for (const item of set.sentences) {
    let calledShowImage = false;
    const req = {
      purpose: 'reply',
      systemInstruction: PromptBuilder.standard(bundle, 'B1', mode, undefined, NO_VIDEO_STATE, {
        state: NO_IMAGE_STATE,
        cannotSee: false,
      }),
      history: [{ role: 'learner', text: item.sentence }],
      tools,
    };
    for await (const event of llm.streamChat(req, AbortSignal.timeout(5_000))) {
      if (event.type === 'tool_call' && event.call.name === 'show_image') calledShowImage = true;
    }
    outcomes.push({ shown: calledShowImage });
  }
  return outcomes;
}

async function runReal(set) {
  const delayMs = Number(process.env.TURN_DELAY_MS ?? 8_000);
  const { credentials } = await registerLearner({ prefix: 'eval-image-intent' });
  const outcomes = [];
  for (const item of set.sentences) {
    const token = await login(credentials);
    const session = await startSession(token);
    const socket = await connect(token, session.id);
    const outcome = await new Promise((resolve) => {
      let shown = false;
      const timer = setTimeout(() => resolve({ failed: 'TIMEOUT' }), 40_000);
      socket.on('reply:images', (p) => {
        if ((p?.cards?.length ?? 0) > 0) shown = true;
      });
      socket.once('reply:done', () => {
        clearTimeout(timer);
        resolve({ shown });
      });
      socket.once('reply:error', (p) => {
        clearTimeout(timer);
        resolve({ failed: p?.code ?? 'REPLY_ERROR' });
      });
      socket.emit('turn:text', { sessionId: session.id, text: item.sentence, voice: false });
    });
    socket.disconnect();
    outcomes.push(outcome);
    await sleep(delayMs);
  }
  return outcomes;
}

const useReal = process.argv.includes('--real') || process.env.EVAL_REAL === '1';
const set = JSON.parse(readFileSync(SET_FILE, 'utf8'));
const model = useReal ? process.env.LLM_MODEL_CHAT || 'the configured model' : 'fake-llm (no key)';
const outcomes = useReal ? await runReal(set) : await runFake(set);

const report = scoreImageIntent(set, outcomes);
const section = renderSection(report, { date: new Date().toISOString().slice(0, 10), model });
console.log(section);
console.log(
  `SC-002 (${useReal ? 'real' : 'fake smoke'}): wants=${report.truePositive}/${report.wants}, ` +
    `ordinary=${report.falsePositive}/${report.ordinary}`,
);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ report, outcomes }, null, 2));
if (process.env.WRITE === '1') {
  writeFileSync(METRICS_FILE, replaceSection(readFileSync(METRICS_FILE, 'utf8'), section));
  console.log(`written to ${METRICS_FILE}`);
}
if (useReal && !meetsTarget(report)) process.exit(1);
