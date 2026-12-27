#!/usr/bin/env node
// Evaluation (docs/evaluation.md, AI-2): does the partner still know what the learner said earlier in the
// same talk? Two talks: facts, a correction of one fact, small talk, then questions about them, one of
// them about something never said. Prints every answer: the word lists are a first pass, a person reads them.
//   node scripts/measure-context.mjs      (running stack with a real model; TURN_DELAY_MS, OUT=<file>)
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { connect, registerLearner, sendTurn, startSession } from './corrections-stack.mjs';

// Two talks run at once, so 8 s keeps the free Gemini key under its 15 requests a minute.
const TURN_DELAY_MS = Number(process.env.TURN_DELAY_MS ?? 8_000);
const UNKNOWN =
  /(don't|do not|didn't|did not|haven't|have not|not sure|never).*(know|told|tell|mention|said|say|share)|not sure|remind me/i;

const TALKS = [
  {
    said: [
      'Hi! My name is Minh and I work as a nurse in Da Nang.',
      'I have a cat. Her name is Mochi.',
      'Next month I will travel to Hue with my cousin.',
      'I like cooking in the evening after work.',
      "Actually, my cousin can't come. I will go with my best friend Lan.",
      'We want to go there by train because it is cheap.',
      'I also like listening to old music when I cook.',
      'Yesterday it rained all day, so I stayed at home.',
      'I watched a film about the sea.',
      'My favourite food is noodle soup with beef.',
      'I drink coffee every morning.',
      'Sometimes I read the news on my phone.',
    ],
    asked: [
      { text: 'Do you remember what my job is?', want: /nurse/i },
      { text: "What is my cat's name?", want: /mochi/i },
      { text: 'Who will go with me on my trip?', want: /lan\b/i },
      { text: 'How will we get there?', want: /train/i },
      { text: 'Which city will I visit?', want: /hue|huế/i },
      { text: "What is my brother's name?", want: UNKNOWN },
    ],
  },
  {
    said: [
      'Hello! I am a student and I study biology in Can Tho.',
      'I play the guitar. My teacher is Mr. Hung.',
      'My guitar lesson is on Tuesday.',
      'I live with my grandmother.',
      'Oh sorry, the guitar lesson moved to Friday.',
      'My grandmother grows tomatoes behind the house.',
      'I usually go to school by bus.',
      'Last week I lost my umbrella on it.',
      'I am saving money to buy a camera.',
      'The weather is very hot these days.',
      'I want to improve my pronunciation.',
      'I ate bread with eggs this morning.',
    ],
    asked: [
      { text: 'Do you remember what I study?', want: /biology/i },
      { text: 'When is my guitar lesson now?', want: /friday/i },
      { text: 'What does my grandmother grow?', want: /tomato/i },
      { text: 'Where did I lose my umbrella?', want: /\bbus\b/i },
      { text: 'What do I want to buy?', want: /camera/i },
      { text: 'How old am I?', want: UNKNOWN },
    ],
  },
];

async function runTalk({ said, asked }) {
  const { token } = await registerLearner({ prefix: 'measure-context' });
  const session = await startSession(token);
  const socket = await connect(token, session.id);
  const say = async (text) => {
    const [turn] = await Promise.all([sendTurn(socket, session.id, text), sleep(TURN_DELAY_MS)]);
    return turn.ok ? (turn.message?.content ?? '') : `(${turn.errorCode})`;
  };
  for (const text of said) await say(text);
  const answers = [];
  for (const { text, want } of asked) {
    const reply = await say(text);
    answers.push({ text, reply, right: want.test(reply) });
  }
  socket.disconnect();
  return answers;
}

const answers = (await Promise.all(TALKS.map(runTalk))).flat();
for (const { text, reply, right } of answers) {
  console.log(`${right ? 'ok  ' : 'MISS'} ${text}\n     ${reply}`);
}
console.log(`right: ${answers.filter(({ right }) => right).length} of ${answers.length}`);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(answers, null, 2));
