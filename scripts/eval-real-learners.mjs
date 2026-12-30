#!/usr/bin/env node
// How often the correction cards are right on sentences of real learners (real model, no stack).
//   Get wi+locness_v2.1.bea19.tar.gz from https://www.cl.cam.ac.uk/research/nl/bea2019st/ and unpack it OUTSIDE
//   the repository: the licence is for non-commercial research and allows excerpts under 100 words only.
//   npm run build --workspace=conversation-svc && WI=<folder>/m2 node scripts/eval-real-learners.mjs
// COUNT (default 40) wrong and as many right sentences per level A, B and C; BANDS=A,B takes fewer levels.
// SHIFT=0.5 takes other sentences: tune on the usual ones, then test on these.
// OUT=<file, outside the repository> keeps every card: one annotator is not the only right answer, so read the
// cards that differ. Only a local model: the sentences must not go to a free service that may keep them.
import 'reflect-metadata';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { judge, pick } from './eval-real-learners-lib.mjs';

process.loadEnvFile('.env');
const DIST = '../apps/conversation-svc/dist';
const load = createRequire(import.meta.url);
const { Logger } = load('@nestjs/common');
const { createStructuredLlm } = load(`${DIST}/llm/llm.module.js`);
const { MistakeAnalyser } = load(`${DIST}/corrections/mistake-analyser.js`);
const { normaliseText } = load(`${DIST}/corrections/analysis-schema.js`);
const { sentenceEdits } = load(`${DIST}/corrections/sentence-edits.js`);
const { PromptBundle } = load(`${DIST}/prompts/prompt-bundle.js`);
Logger.overrideLogger(['error']);

if (!process.env.WI) throw new Error('WI=<folder of the .m2 files> is missing');
// The app gives up after 4 to 10 s. Here only the quality counts, so a busy computer changes nothing.
const TIMEOUT_MS = 60_000;
const config = {
  ...process.env,
  LLM_PROVIDER: 'ollama',
  LLM_FALLBACK_MODEL: '',
  LLM_REQUEST_TIMEOUT_MS: TIMEOUT_MS,
  LLM_MAX_RETRIES: 0,
  TOPIC_GENERATION_TIMEOUT_MS: TIMEOUT_MS,
  CORRECTION_ANALYSIS_TIMEOUT_MS: TIMEOUT_MS,
};
const analyser = new MistakeAnalyser(createStructuredLlm(config), PromptBundle.load(), config);
const COUNT = Number(process.env.COUNT ?? 40);
const SHIFT = Number(process.env.SHIFT ?? 0);
const LEVELS = { A: 'A2', B: 'B1', C: 'C1' };

const rows = [];
for (const band of (process.env.BANDS ?? 'A,B,C').split(',')) {
  const file = readFileSync(`${process.env.WI}/${band}.dev.gold.bea19.m2`, 'utf8');
  const blocks = file.trim().split(/\n\n+/);
  const total = { band, wrong: 0, anyCard: 0, place: 0, same: 0, right: 0, falseAlarm: 0 };
  const cards = { same: 0, place: 0, other: 0 };
  const times = [];
  let failed = 0;
  const items = [
    ...pick(blocks, COUNT, ({ accepted }) => accepted.length > 0, SHIFT),
    ...pick(blocks, COUNT, ({ accepted }) => accepted.length === 0, SHIFT),
  ];
  for (const item of items) {
    const started = Date.now();
    let found;
    try {
      found = await analyser.analyse(item.sentence, LEVELS[band]);
    } catch {
      failed += 1;
      continue;
    }
    times.push(Date.now() - started);
    const verdicts = found.map(({ corrected }) =>
      judge(item, corrected, sentenceEdits, normaliseText),
    );
    if (item.accepted.length > 0) {
      for (const verdict of verdicts) cards[verdict] += 1;
      total.wrong += 1;
      total.anyCard += found.length > 0;
      total.place += verdicts.some((verdict) => verdict !== 'other');
      total.same += verdicts.includes('same');
    } else {
      total.right += 1;
      total.falseAlarm += found.length > 0;
    }
    rows.push({
      band,
      sentence: item.sentence,
      annotator: item.single,
      cards: found.map(({ wrong, corrected }, i) => ({ verdict: verdicts[i], wrong, corrected })),
    });
  }
  const medianMs = times.sort((a, b) => a - b)[Math.floor(times.length / 2)];
  console.log(JSON.stringify({ ...total, cardsOnWrong: cards, failed, medianMs }));
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(rows, null, 1));
}
