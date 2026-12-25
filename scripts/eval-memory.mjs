#!/usr/bin/env node
// T008 (feature 016, SC-001, SC-002, research R3, R6, R7): compares the search by meaning with a plain
// keyword search on apps/conversation-svc/test/fixtures/memory-questions.json and times the vectors.
//   npm run dev:local            (or only speech-svc, with EMBED_ENGINE=onnx)
//   node scripts/eval-memory.mjs [--tts] [--misses]
// --tts: the service makes speech all the time while the vectors are timed. --misses: lists the
// questions of the test part that went wrong. The thresholds are chosen on the tuning part only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

import {
  chooseThreshold,
  MISTAKE_TEXTS,
  rankByMeaning,
  rankByWords,
  score,
} from './eval-memory-lib.mjs';

const URL = process.env.SPEECH_SVC_URL ?? 'http://localhost:8001';
const SET = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../apps/conversation-svc/test/fixtures/memory-questions.json'),
    'utf8',
  ),
);
const withTts = process.argv.includes('--tts');
const withMisses = process.argv.includes('--misses');

async function post(path, body) {
  const res = await fetch(`${URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} answered ${res.status}: ${await res.text()}`);
  return res;
}

async function embed(texts) {
  const vectors = [];
  for (let i = 0; i < texts.length; i += 32)
    vectors.push(
      ...(await (await post('/embeddings', { texts: texts.slice(i, i + 32) })).json()).vectors,
    );
  return vectors;
}

/** Both searches over one part; every entry already has the `text` to compare. */
async function rankPart({ items, questions }) {
  const vectors = await embed(items.map((item) => item.text));
  const asked = await embed(questions.map((q) => q.text));
  return {
    meaning: asked.map((vector) => rankByMeaning(items, vectors, vector)),
    words: questions.map((q) => rankByWords(items, q.text)),
  };
}

const percent = (value) => `${(value * 100).toFixed(0)} %`;

async function compare(name, { tuning, test }) {
  const tuned = await rankPart(tuning);
  const ranked = await rankPart(test);
  const threshold = chooseThreshold(tuning.questions, tuned.meaning);
  const rows = {
    'meaning, no threshold': score(test.questions, ranked.meaning),
    [`meaning, threshold ${threshold}`]: score(test.questions, ranked.meaning, threshold),
    keywords: score(test.questions, ranked.words),
  };
  console.log(`\n${name}`);
  console.table(
    Object.fromEntries(
      Object.entries(rows).map(([label, r]) => [
        label,
        {
          'right in first 3': percent(r.top3),
          first: percent(r.top1),
          'nothing when none': percent(r.empty),
        },
      ]),
    ),
  );
  if (!withMisses) return;
  for (const i of rows[`meaning, threshold ${threshold}`].misses) {
    const found = ranked.meaning[i].slice(0, 3).map((r) => `${r.id} ${r.score.toFixed(2)}`);
    console.log(`  ${test.questions[i].right ?? 'none'} | ${test.questions[i].text} | ${found}`);
  }
}

async function time() {
  let running = withTts;
  let clips = 0;
  const speech = (async () => {
    while (running) {
      const text = `This is sentence number ${(clips += 1)}, and it takes a little time to say.`;
      // Without ffmpeg this answers an error, but only after the sentence was synthesised.
      await post('/tts', { text, voice: 'af_heart', speed: 'normal' }).catch(() => undefined);
    }
  })();
  if (withTts) await new Promise((resolve) => setTimeout(resolve, 1_000));
  const texts = SET.memories.test.questions.map((q) => q.text);
  const times = [];
  for (const text of [...texts, ...texts]) {
    const start = performance.now();
    await post('/embeddings', { texts: [text] });
    times.push(performance.now() - start);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  running = false;
  await speech;
  times.sort((a, b) => a - b);
  const at = (share) => `${times[Math.floor((times.length - 1) * share)].toFixed(0)} ms`;
  console.log(
    `\nOne vector ${withTts ? `while speech is made (${clips} clips)` : 'idle'}, ${times.length} times:` +
      ` median ${at(0.5)}, 95 % ${at(0.95)}, slowest ${at(1)}`,
  );
}

await compare('Memories', SET.memories);
for (const [name, toText] of Object.entries(MISTAKE_TEXTS)) {
  const withText = (entries) => entries.map((m) => ({ ...m, text: toText(m) }));
  const part = ({ items, questions }) => ({
    items: withText(items),
    questions: withText(questions),
  });
  await compare(`Mistakes: ${name}`, {
    tuning: part(SET.mistakes.tuning),
    test: part(SET.mistakes.test),
  });
}
await time();
