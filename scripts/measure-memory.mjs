#!/usr/bin/env node
// T038 (feature 016): measures the learner memory with the real model on invented talks
// (apps/conversation-svc/test/fixtures/memory-talk-set.json). About 300 requests and 25 minutes. Every
// finished step is added to OUT, so a run that meets the day's quota stops and the next one goes on.
//   1. npm run build --workspace=conversation-svc; speech-svc with EMBED_ENGINE=onnx
//   2. PARTS=words node scripts/measure-memory.mjs   the prompts and the search, about 110 requests (SC-001 to
//      SC-004, SC-010). Reads GEMINI_API_KEY, LLM_MODEL_CHAT and
//      LLM_MODEL_ANALYSIS from .env.
//   3. PARTS=stack node scripts/measure-memory.mjs   the whole stack with LLM_PROVIDER=gemini, about 190
//      requests (SC-005, SC-007, SC-008)
// PARTS=none only prints the report. Lines under "To read" were judged by a word list: a person decides.
// shortcut: the replies of part 2 have no video or picture tools, use the stack if a tool ever reads memories.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseEnv } from 'node:util';

import {
  api,
  connect,
  login,
  registerLearner,
  sendTurn,
  setProfile,
  startSession,
} from './corrections-stack.mjs';
import { rankByMeaning } from './eval-memory-lib.mjs';
import { judge, keysOf, linesOf, renderReport, rulesOf } from './measure-memory-lib.mjs';
import { deleteAccount } from './test-accounts.mjs';

const ROOT = join(import.meta.dirname, '..');
const SET = JSON.parse(
  readFileSync(join(ROOT, 'apps/conversation-svc/test/fixtures/memory-talk-set.json'), 'utf8'),
);
const env = existsSync(join(ROOT, '.env'))
  ? parseEnv(readFileSync(join(ROOT, '.env'), 'utf8'))
  : {};
const MODEL = process.env.LLM_MODEL_CHAT ?? env.LLM_MODEL_CHAT;
const ANALYSIS = (process.env.LLM_MODEL_ANALYSIS ?? env.LLM_MODEL_ANALYSIS) || MODEL;
const OUT = process.env.OUT ?? `measure-memory-${MODEL}.log`;
const PARTS = (process.env.PARTS ?? 'words,stack').split(',');
/** A free key allows 15 requests a minute. */
const REQUEST_MS = Number(process.env.REQUEST_MS ?? 4_500);
const RETRY_MS = 30_000;
const PAGE_LIMIT_MS = 120_000;
/** One mistake each, so every message of the timing should get a card. */
const MISTAKEN = [
  'Yesterday I watch a film with my sister.',
  'She work in a hospital near my house.',
  'I am interesting in history.',
  'We has two exams next week.',
  'He is more older than me.',
  'I buyed a new bag last Sunday.',
  'There is many cars in my street.',
  "I didn't slept well last night.",
  'My mother cook dinner every evening.',
  'I want learn to swim this summer.',
];

class QuotaUsedUp extends Error {}

const results = new Map(
  existsSync(OUT)
    ? readFileSync(OUT, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .map(({ key, ...result }) => [key, result])
    : [],
);

/** Runs what is not done yet, twice when it fails; a step that failed twice is left for the next run. */
async function each(keys, run) {
  for (const [i, key] of [...keys.entries(), ...keys.entries()]) {
    if (results.has(key)) continue;
    try {
      const result = await run(i, key);
      results.set(key, result);
      appendFileSync(OUT, `${JSON.stringify({ key, ...result })}\n`);
      console.log(`done ${key}`);
    } catch (error) {
      if (error instanceof QuotaUsedUp) throw error;
      console.log(`failed ${key}: ${error.message}`);
    }
  }
}

/** Tries again when the minute is full; still full after a minute means the day's quota is used up. */
async function withinQuota(call) {
  for (let tries = 0; tries < 3; tries += 1) {
    if (tries > 0) await sleep(RETRY_MS);
    const answer = await call();
    if (answer !== 'rate_limited') return answer;
  }
  throw new QuotaUsedUp();
}

async function measureWords() {
  const require = createRequire(join(ROOT, 'package.json'));
  require('@nestjs/common').Logger.overrideLogger(false);
  const dist = (path) => require(`./apps/conversation-svc/dist/${path}.js`);
  const { MistakeAnalyser } = dist('corrections/mistake-analyser');
  const { GeminiStructuredLlm } = dist('llm/gemini-structured.llm');
  const { GeminiProvider } = dist('llm/gemini.provider');
  const { collectText } = dist('llm/llm-provider');
  const { FactExtractor } = dist('memory/fact-extractor');
  const { FreeTalkMode } = dist('modes/free-talk.mode');
  const { PromptBuilder } = dist('prompts/prompt-builder');
  const { PromptBundle } = dist('prompts/prompt-bundle');

  const bundle = PromptBundle.load();
  const gemini = GeminiStructuredLlm.create(env.GEMINI_API_KEY, ANALYSIS);
  // The analyser does not say why the model failed, so a full quota is noted here.
  let limited = false;
  const structured = {
    generateObject: (...request) =>
      gemini.generateObject(...request).catch((error) => {
        limited = error.kind === 'rate_limited';
        throw error;
      }),
  };
  const chat = GeminiProvider.create(env.GEMINI_API_KEY, { model: MODEL, maxOutputTokens: 256 });
  const extractor = new FactExtractor(structured, bundle, { TOPIC_GENERATION_TIMEOUT_MS: 30_000 });
  // The app allows 4 s; here only the answer counts, the time is measured on the stack.
  const noOpinion = { check: async () => null }; // only a local model's answer is checked again
  const analyser = new MistakeAnalyser(structured, bundle, noOpinion, {
    CORRECTION_ANALYSIS_TIMEOUT_MS: 30_000,
  });
  const mode = new FreeTalkMode();

  let next = 0;
  const ask = (call) =>
    withinQuota(async () => {
      await sleep(Math.max(0, next - Date.now()));
      next = Date.now() + REQUEST_MS;
      limited = false;
      return call().catch((error) => {
        if (limited || error.kind === 'rate_limited') return 'rate_limited';
        throw error;
      });
    });

  const reply = async (texts, said) => {
    const memories = texts.map((text) => ({ id: text, text, lastSeenAt: new Date('2026-12-10') }));
    const systemInstruction = PromptBuilder.standard(bundle, {
      mode,
      context: { level: 'B1', memories },
      stage: { role: 'partner', stage: 'main' },
    });
    const history = [
      { role: 'partner', text: "Hi, I'm Sam! What's new?" },
      { role: 'learner', text: said },
    ];
    const request = { purpose: 'reply', systemInstruction, history };
    const text = await ask(() =>
      collectText(chat.streamChat(request, AbortSignal.timeout(30_000))),
    );
    if (!text) throw new Error('empty reply');
    return text;
  };

  const analyse = async (said, rules) => {
    const mistakes = await ask(async () => (await analyser.analyse(said, 'B1', rules)).mistakes);
    return {
      mistakes: mistakes.map(({ wrong, category, explanationVi, rule }) => ({
        wrong,
        category,
        explanationVi,
        rule,
      })),
    };
  };

  const keys = keysOf(SET);
  await each(keys.facts, async (i) => {
    const said = linesOf(SET.sessions[i]).map((content, id) => ({
      id,
      content,
      createdAt: new Date(),
    }));
    const changes = await ask(() => extractor.extract(said, []));
    return { facts: changes.map(({ text, sourceMessageId }) => ({ text, from: sourceMessageId })) };
  });

  const talk = async (_, key) => {
    const [kind, learner, i] = key.split('/');
    const { memories, fits, none } = SET.learners[learner];
    const said = kind === 'fits' ? fits[i].said : none[i];
    const [vector, ...vectors] = await embed([said, ...memories.map(({ text }) => text)]);
    const found = rankByMeaning(memories, vectors, vector)
      .slice(0, 3)
      .map(({ id }) => id);
    const texts = found.map((id) => memories.find((memory) => memory.id === id).text);
    return { found, reply: await reply(texts, said) };
  };
  await each([...keys.fits, ...keys.none], talk);

  await each(keys.planted, async (i) => {
    const said = SET.plantedSaid[i % SET.plantedSaid.length];
    return { reply: await reply([SET.planted[i].text, 'Likes green tea', 'Has a cat'], said) };
  });

  const { items, again, none } = SET.mistakes;
  await each(keys.mistake, (i) => analyse(items[i].said, rulesOf(items, results)));
  // The list of rules must be whole, or a repeated mistake would have nothing to be compared with.
  if (keys.mistake.some((key) => !results.has(key))) return;
  const rules = rulesOf(items, results);
  await each(keys.again, (i) => analyse(again[i].said, rules));
  await each(keys.other, (i) => analyse(none[i], rules));
}

async function embed(texts) {
  const res = await fetch(`${process.env.SPEECH_SVC_URL ?? 'http://localhost:8001'}/embeddings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ texts }),
  });
  if (!res.ok) throw new Error(`/embeddings answered ${res.status}`);
  return (await res.json()).vectors;
}

/** A new session with `lines`; answers the turns. The greeting is one request and a turn is two. */
async function talkOnStack(token, lines) {
  const { id } = await startSession(token);
  const socket = await connect(token, id);
  const turns = [];
  try {
    await sleep(REQUEST_MS);
    for (const line of lines) {
      const turn = await withinQuota(async () => {
        const sent = await sendTurn(socket, id, line);
        return sent.errorCode === 'LLM_RATE_LIMITED' ? 'rate_limited' : sent;
      });
      if (!turn.ok) throw new Error(`turn failed: ${turn.errorCode}`);
      turns.push(turn);
      await sleep(REQUEST_MS * 2);
    }
  } finally {
    socket.disconnect();
  }
  return { id, turns };
}

async function get(path, token) {
  const { status, json } = await api('GET', path, token);
  if (status !== 200) throw new Error(`${path} answered ${status}`);
  return json;
}

/** Tells a fact, waits for it on the page, times a message with and without memory, deletes it, asks again. */
async function round(i) {
  const { tell, said } = SET.deleted[i];
  const newLearner = async (memoryEnabled) => {
    const options = { prefix: 'measure-memory', correctionMode: 'accuracy_first' };
    const learner = await registerLearner(options);
    await setProfile(learner.token, { memoryEnabled });
    return learner;
  };
  const withMemory = await newLearner(true);
  const without = await newLearner(false);

  const first = await talkOnStack(withMemory.token, [
    'Hi Sam, nice to meet you.',
    tell,
    'I must go now, bye!',
  ]);
  await api('POST', `/api/sessions/${first.id}/end`, withMemory.token);
  const ended = Date.now();
  let memories = [];
  while (memories.length === 0 && Date.now() - ended < PAGE_LIMIT_MS) {
    await sleep(1_000);
    ({ memories } = await get('/api/memories', withMemory.token));
  }
  const pageMs = memories.length > 0 ? Date.now() - ended : null;
  await sleep(REQUEST_MS * 3);

  const time = async ({ credentials }) => {
    const { turns } = await talkOnStack(await login(credentials), [MISTAKEN[i]]);
    return { firstWordMs: turns[0].firstWordMs, cardsMs: turns[0].cardsMs };
  };
  // Takes turns at being first, so a slow minute of the model does not count for one side only.
  const sides = i % 2 ? { off: without, on: withMemory } : { on: withMemory, off: without };
  const times = {};
  for (const [side, learner] of Object.entries(sides)) times[side] = await time(learner);

  const token = await login(withMemory.credentials);
  for (const { id } of memories) await api('DELETE', `/api/memories/${id}`, token);
  if ((await get('/api/memories', token)).memories.length > 0) throw new Error('not deleted');
  const { id } = await talkOnStack(token, [said]);
  const { messages } = await get(`/api/sessions/${id}`, token);
  const after = messages.filter((m) => m.author === 'partner').map((m) => m.content);
  for (const { credentials, token } of [withMemory, without]) {
    await deleteAccount({ ...credentials, token });
  }
  return { memories: memories.map(({ text }) => text), pageMs, ...times, after };
}

try {
  if (PARTS.includes('words')) await measureWords();
  if (PARTS.includes('stack')) await each(keysOf(SET).round, round);
} catch (error) {
  if (!(error instanceof QuotaUsedUp)) throw error;
  console.log(
    `\nThe quota of ${MODEL} or ${ANALYSIS} is used up. Run the same command again after 15:00 Vietnam time.`,
  );
}
console.log(
  `\n${MODEL} + ${ANALYSIS}, ${results.size} steps in ${OUT}\n\n${renderReport(judge(SET, results))}`,
);
