#!/usr/bin/env node
// Lets a model play a Vietnamese learner and talk with the real reply step, then counts how well the partner
// keeps the learner's level (real models, no stack, no database).
//   npm run build --workspace=conversation-svc && node scripts/eval-talks.mjs
// LEVELS (default A1,A2,B1,C1), TURNS (default 8), DELAY_MS (default 0, spaces the calls of a free key) and
// OUT=<file> for the talks: the numbers do not say if a talk is any good, so read some.
// The model comes from .env (LLM_PROVIDER, LLM_MODEL_CHAT…) or from the shell, which wins.
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

import { checkLevel } from './eval-talks-lib.mjs';

process.loadEnvFile('.env');
const DIST = '../apps/conversation-svc/dist';
const load = createRequire(import.meta.url);
const { Logger } = load('@nestjs/common');
const { createLlmProvider, createStructuredLlm } = load(`${DIST}/llm/llm.module.js`);
const { PromptBundle } = load(`${DIST}/prompts/prompt-bundle.js`);
const { GenerateReplyStep } = load(`${DIST}/turns/steps/generate-reply.step.js`);
const { newTurnContext } = load(`${DIST}/turns/turn-step.js`);
const { ConversationToolRegistry } = load(`${DIST}/tools/tool-registry.js`);
const { FreeTalkMode } = load(`${DIST}/modes/free-talk.mode.js`);
Logger.overrideLogger(['error']);

const LEVELS = (process.env.LEVELS ?? 'A1,A2,B1,C1').split(',');
const TURNS = Number(process.env.TURNS ?? 8);
const config = {
  ...process.env,
  LLM_MAX_OUTPUT_TOKENS: 512,
  LLM_REQUEST_TIMEOUT_MS: 20_000,
  LLM_MAX_RETRIES: 1,
  TOPIC_GENERATION_TIMEOUT_MS: 20_000,
};

const LEARNERS = [
  'Lan, a nurse in Da Nang. She talks about her long shifts, her small daughter and cooking.',
  'Minh, a student of computer science in Hanoi. He talks about football, games and his exams.',
  'Hoa, who sells coffee in Da Lat. She talks about her shop, the rain and a trip she wants to make.',
];
const HOW_THEY_WRITE = {
  A1: '3 to 8 very easy words, often with a missing article, "s" or past form',
  A2: '6 to 12 easy words, with a mistake in every second message',
  B1: '10 to 20 words, with a small mistake now and then',
  B2: '15 to 30 words, nearly without mistakes',
  C1: '20 to 40 words, precise and without mistakes',
};
const MESSAGE = {
  type: 'object',
  properties: { message: { type: 'string' } },
  required: ['message'],
};

const learnerModel = createStructuredLlm(config);
const tools = new ConversationToolRegistry([]);
const step = new GenerateReplyStep(
  createLlmProvider(config),
  { get: () => new FreeTalkMode() },
  PromptBundle.load(),
  tools,
  { load: async () => ({ pictures: [], complete: true }) },
  {},
);
const pause = () => sleep(Number(process.env.DELAY_MS ?? 0));

/** What the played learner says next. */
async function learnerSays(who, level, history) {
  if (history.length === 0) return 'Hello! I am fine, thank you.';
  const { message } = await learnerModel.generateObject(
    {
      purpose: 'talk_learner',
      systemInstruction: `You play a Vietnamese learner of English in a chat with a friend: ${who} English level: ${level}. Write only the next message of the learner: ${HOW_THEY_WRITE[level]}. Answer what the friend said and add one new detail of your own life. Ask a question back only now and then. Never write like a teacher or an assistant.`,
      input: history
        .slice(-8)
        .map(({ role, text }) => `${role === 'learner' ? 'LEARNER' : 'FRIEND'}: ${text}`)
        .join('\n'),
      jsonSchema: MESSAGE,
    },
    AbortSignal.timeout(20_000),
  );
  await pause();
  return message.trim();
}

/** One reply of the real step, as `ConversationService` would ask for it. */
async function partnerSays(level, history, text, turnCount) {
  const session = { id: 's', userId: 'u', mode: 'free', cefrLevel: level, turnCount };
  const context = newTurnContext({
    session: { ...session, topicSnapshot: null },
    body: {},
    signal: AbortSignal.timeout(30_000),
    emit: { delta: () => {} },
  });
  context.input = text;
  context.history = [...history];
  await step.handle(context, async () => {});
  if (context.failure) throw context.failure;
  await pause();
  return context.replyText.trim();
}

const percent = (part, whole) => `${whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10} %`;
const sum = (items, value) => items.reduce((total, item) => total + value(item), 0);
const talks = [];
for (const level of LEVELS) {
  const replies = [];
  for (const who of LEARNERS) {
    const history = [];
    for (let turn = 0; turn < TURNS; turn += 1) {
      const said = await learnerSays(who, level, history);
      const reply = await partnerSays(level, history, said, turn);
      history.push({ role: 'learner', text: said }, { role: 'partner', text: reply });
      replies.push({ text: reply, ...checkLevel(reply, level) });
    }
    talks.push({ level, who, history });
  }
  const words = sum(replies, (reply) => reply.words);
  const openings = replies.map((reply) => reply.text.split(/\s+/).slice(0, 3).join(' '));
  console.log(
    [
      `${level}: ${replies.length} replies, ${words} words`,
      `above the level ${percent(
        sum(replies, (reply) => reply.hard.length),
        words,
      )}`,
      `not in the list ${percent(
        sum(replies, (reply) => reply.unlisted.length),
        words,
      )}`,
      `${(sum(replies, (reply) => reply.wordsPerSentence) / replies.length).toFixed(1)} words a sentence`,
      `question at the end ${percent(replies.filter((reply) => /\?["”)]?$/.test(reply.text)).length, replies.length)}`,
      `different openings ${new Set(openings).size}`,
    ].join(' | '),
  );
  console.log(`  above: ${[...new Set(replies.flatMap((reply) => reply.hard))].join(', ')}`);
  console.log(`  not in the list: ${[...new Set(replies.flatMap((r) => r.unlisted))].join(', ')}`);
}
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(talks, null, 2));
