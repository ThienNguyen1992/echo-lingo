#!/usr/bin/env node
// T075 (feature 007, SC-001): evaluates the 10-picture Image talk set (`image-eval-set.json`).
// Runs on the fake model with NO API key (`node scripts/eval-image-talk.mjs`) to prove the harness
// and report table work; the owner runs it with the real Gemini model (`GEMINI_API_KEY` +
// `LLM_PROVIDER=gemini`) and reviews the printed table for `docs/metrics.md`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { replaceSection } from './eval-corrections-lib.mjs';
import { meetsTarget, renderSection, scoreImageTalk } from './eval-image-talk-lib.mjs';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const SET_FILE = 'apps/conversation-svc/test/fixtures/image-eval-set.json';
const METRICS_FILE = 'docs/metrics.md';
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
);

function loadEnvSafe() {
  if (!existsSync('.env')) return;
  try {
    process.loadEnvFile('.env');
  } catch {
    // ignore
  }
}

function loadConversationModules() {
  const { FakeLlmProvider } = require('./apps/conversation-svc/dist/llm/fake-llm.provider.js');
  const { GeminiProvider } = require('./apps/conversation-svc/dist/llm/gemini.provider.js');
  const { ImageTalkMode } = require('./apps/conversation-svc/dist/modes/image-talk.mode.js');
  const { PromptBuilder } = require('./apps/conversation-svc/dist/prompts/prompt-builder.js');
  const { PromptBundle } = require('./apps/conversation-svc/dist/prompts/prompt-bundle.js');
  return { FakeLlmProvider, GeminiProvider, ImageTalkMode, PromptBuilder, PromptBundle };
}

async function collect(stream) {
  let out = '';
  for await (const event of stream) {
    if (event.type === 'text') out += event.text;
  }
  return out.trim();
}

async function fetchPicture(item, useReal) {
  if (!useReal) {
    return {
      label: `Picture 1 of 1, stock photo, subject: ${item.id.replaceAll('-', ' ')}`,
      mime: 'image/png',
      data: TINY_PNG,
    };
  }
  const res = await fetch(item.address, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`photo fetch ${res.status}`);
  const mime = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0].trim();
  return {
    label: `Picture 1 of 1, stock photo, subject: ${item.id.replaceAll('-', ' ')}`,
    mime,
    data: new Uint8Array(await res.arrayBuffer()),
  };
}

async function evaluateOne(item, { llm, mode, bundle, PromptBuilder }, useReal) {
  try {
    const picture = await fetchPicture(item, useReal);
    const signal = AbortSignal.timeout(30_000);
    const opener = await collect(
      llm.streamChat(
        {
          purpose: 'opener',
          systemInstruction: PromptBuilder.standard(bundle, {
            mode,
            context: {
              level: 'B1',
              opener: 'picture',
              hasPicture: true,
              imageStep: { step: 1, question: 1 },
            },
          }),
          history: [],
          instruction: mode.openingInstruction({ level: 'B1', opener: 'picture' }),
          pictures: [picture],
        },
        signal,
      ),
    );
    const reply = await collect(
      llm.streamChat(
        {
          purpose: 'reply',
          systemInstruction: PromptBuilder.standard(bundle, {
            mode,
            context: {
              level: 'B1',
              opener: 'picture',
              hasPicture: true,
              imageStep: { step: 1, question: 2 },
            },
          }),
          history: [
            { role: 'partner', text: opener },
            { role: 'learner', text: item.falseDetail },
          ],
          pictures: [picture],
        },
        signal,
      ),
    );
    return { opener, reply };
  } catch (error) {
    return { failed: error instanceof Error ? error.message : String(error) };
  }
}

loadEnvSafe();
const useReal = process.argv.includes('--real') || process.env.EVAL_REAL === '1';
const { FakeLlmProvider, GeminiProvider, ImageTalkMode, PromptBuilder, PromptBundle } =
  loadConversationModules();

if (useReal && !process.env.GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY is required when --real / EVAL_REAL=1 is set.');
  process.exit(2);
}

const model = useReal ? process.env.LLM_MODEL_CHAT || 'gemini-3.5-flash-lite' : 'fake-llm (no key)';
const llm = useReal
  ? GeminiProvider.create(process.env.GEMINI_API_KEY, {
      model,
      maxOutputTokens: Number(process.env.LLM_MAX_OUTPUT_TOKENS || 256),
    })
  : new FakeLlmProvider(0, 0);
const mode = new ImageTalkMode();
const bundle = PromptBundle.load();
const set = JSON.parse(readFileSync(SET_FILE, 'utf8'));

const outcomes = [];
for (const item of set.pictures) {
  outcomes.push(await evaluateOne(item, { llm, mode, bundle, PromptBuilder }, useReal));
  // Two calls a picture: this keeps to the 15 requests a minute of a free key.
  if (useReal) await sleep(8_000);
}

const report = scoreImageTalk(set, outcomes);
const section = renderSection(report, { date: new Date().toISOString().slice(0, 10), model });
console.log(section);
console.log(
  `SC-001 (${useReal ? 'real' : 'fake smoke'}): opener=${report.openerHits}/${report.total}, ` +
    `hallucinations=${report.hallucinations}, corrections=${report.correctionHits}/${report.total}`,
);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ report, outcomes }, null, 2));
if (process.env.WRITE === '1') {
  writeFileSync(METRICS_FILE, replaceSection(readFileSync(METRICS_FILE, 'utf8'), section));
  console.log(`written to ${METRICS_FILE}`);
}
if (useReal && !meetsTarget(report)) process.exit(1);
