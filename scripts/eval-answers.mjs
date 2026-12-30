#!/usr/bin/env node
// Mistakes that only the question before shows ("What did you do?" – "I go home."), with and without that question
// (real model, no stack):  npm run build --workspace=conversation-svc && node scripts/eval-answers.mjs
// The answers are written for this test, so they are easier than those of real learners. The rule was chosen on the
// first 40 pairs, the other 40 were kept for the test (docs/metrics.md).
import 'reflect-metadata';
import { createRequire } from 'node:module';

process.loadEnvFile('.env');
const DIST = '../apps/conversation-svc/dist';
const load = createRequire(import.meta.url);
const { Logger } = load('@nestjs/common');
const { createStructuredLlm } = load(`${DIST}/llm/llm.module.js`);
const { HttpGrammarChecker } = load(`${DIST}/corrections/grammar-checker.js`);
const { MistakeAnalyser } = load(`${DIST}/corrections/mistake-analyser.js`);
const { PromptBundle } = load(`${DIST}/prompts/prompt-bundle.js`);
Logger.overrideLogger(['error']);

// [question, answer, the right words of a card; none = the answer is right]
// prettier-ignore
const ANSWERS = [
  ["What did you do last weekend?", "I go to the beach with my family.", "went"],
  ["How was your trip to Da Nang?", "It is great and we eat a lot of seafood.", "was ate"],
  ["What did you have for breakfast this morning?", "I have noodles and a cup of coffee.", "had"],
  ["Where did you grow up?", "I live in a small village with my grandparents.", "lived"],
  ["What happened at school yesterday?", "My teacher gives us a difficult test.", "gave"],
  ["What will you do next summer?", "I visited my uncle in Hue.", "will visit"],
  ["Did you see your friends last night?", "Yes, we watch a film together.", "watched"],
  ["How did you learn to swim?", "My father teaches me when I was six.", "taught"],
  ["What did you buy at the market?", "I buy some fruit and a new shirt.", "bought"],
  ["Why were you late yesterday?", "Because I miss the bus.", "missed"],
  ["What does your sister do?", "He is a nurse in a big hospital.", "she"],
  ["Where did your parents meet?", "They meet at a wedding in Hanoi.", "met"],
  ["What was your favourite toy as a child?", "My favourite toy is a red car.", "was"],
  ["What are your plans for tomorrow?", "I played football with my cousins.", "am going to play"],
  ["Did you sleep well last night?", "No, I only sleep four hours.", "slept"],
  ["Tell me about your last birthday.", "My friends make a big cake for me.", "made"],
  ["What did your brother study at university?", "He studies economics for four years.", "studied"],
  ["How did you feel after the exam?", "I feel very tired but happy.", "felt"],
  ["Who did you meet at the party?", "I meet some people from Canada.", "met"],
  ["What did the doctor say?", "He tells me to drink more water.", "told"],
  ["What did you do last weekend?", "I went to the beach with my family."],
  ["What did you do yesterday?", "I don't remember, my memory is bad."],
  ["How was the film?", "It was good, but I prefer comedies."],
  ["Where did you grow up?", "In a small village, and my parents still live there."],
  ["What did you eat last night?", "Pho, because it is my favourite food."],
  ["Did you finish your homework?", "Not yet, I am still doing it."],
  ["What will you do tomorrow?", "I have a meeting at nine in the morning."],
  ["What are your plans for the summer?", "I want to visit my uncle in Hue."],
  ["Did you like the book?", "Yes, I think it is a great story."],
  ["What does your sister do?", "She is a nurse in a big hospital."],
  ["What do you do in your free time?", "I usually play badminton with my cousins."],
  ["Have you ever been to Japan?", "No, but I would like to go one day."],
  ["Why did you choose this job?", "Because I love working with children."],
  ["How did you meet your best friend?", "We were in the same class at school."],
  ["What was your first job?", "I worked in a coffee shop near my school."],
  ["Did your brother go with you?", "No, he lives in another city."],
  ["How long have you lived here?", "I have lived here for ten years."],
  ["What do you usually have for breakfast?", "I have noodles and a cup of coffee."],
  ["What did your teacher say about your essay?", "She said that my ideas are interesting."],
  ["Tell me about your hometown.", "It is a quiet town near the sea."],
  ["What did you do on your last holiday?", "We stay in a hotel near the beach.", "stayed"],
  ["How was the weather in Sapa last week?", "It is very cold and it rains every day.", "was rained"],
  ["What did you cook for dinner yesterday?", "I cook fried rice with eggs.", "cooked"],
  ["When did you start learning English?", "I start when I was ten years old.", "started"],
  ["Where did you go after work yesterday?", "I go to the gym with my colleague.", "went"],
  ["What did your mother give you for Tet?", "She gives me a new jacket.", "gave"],
  ["What will you do after you graduate?", "I found a job in a bank.", "will find"],
  ["What is your brother like?", "She is tall and very funny.", "he"],
  ["How did you get to the airport this morning?", "I take a taxi with my father.", "took"],
  ["What did you read last month?", "I read two books and I like both of them.", "liked"],
  ["Did you win the match on Sunday?", "No, we lose by two goals.", "lost"],
  ["What did you talk about at the meeting?", "We talk about the new project.", "talked"],
  ["Why did you leave your old job?", "Because the salary is too low.", "was"],
  ["What was your school like when you were young?", "It has only five classrooms.", "had"],
  ["Who helped you move house last week?", "My two best friends help me.", "helped"],
  ["What did you do before you came here?", "I work as a waiter in a small restaurant.", "worked"],
  ["How was your first day at university?", "I am nervous because I don't know anybody.", "was didn't"],
  ["What are you going to do this evening?", "I cooked dinner for my parents.", "am going to cook"],
  ["What did the children do in the park?", "They fly kites and play with a dog.", "flew played"],
  ["How did you spend your money last month?", "I spend most of it on books.", "spent"],
  ["What did you do on your last holiday?", "We stayed in a hotel near the beach."],
  ["How was your trip to Sapa?", "It was cold, but the people there are very friendly."],
  ["What did you cook yesterday?", "Nothing, I hate cooking."],
  ["When did you start learning English?", "I started when I was ten years old."],
  ["Why did you leave your old job?", "Because I wanted to earn more money."],
  ["What will you do after you graduate?", "I hope to find a job in a bank."],
  ["What is your brother like?", "He is tall and very funny."],
  ["Did you enjoy the concert?", "Yes, she is my favourite singer."],
  ["What did you buy your mother?", "A scarf, because she likes warm clothes."],
  ["Where did you go for lunch?", "To a small place that sells noodles."],
  ["What time does your class start tomorrow?", "It starts at eight o'clock."],
  ["Did you call your grandmother yesterday?", "Yes, I call her every Sunday."],
  ["What are you going to do this evening?", "I am going to cook dinner for my parents."],
  ["Have you finished the report?", "Yes, I finished it last night."],
  ["How did you become a teacher?", "I studied education at university."],
  ["What did you learn from that trip?", "I learned that I can live without my phone."],
  ["Did you use to play football?", "Yes, but now I play tennis."],
  ["What do your parents do?", "They have a small shop near the station."],
  ["Who did you go with?", "With my cousin, who lives next door."],
  ["What happened to your bike?", "It is broken, so I walk to school now."],
];

const TIMEOUT_MS = 60_000; // only the quality counts here
const config = {
  ...process.env,
  LLM_PROVIDER: 'ollama',
  LLM_FALLBACK_MODEL: '',
  LLM_REQUEST_TIMEOUT_MS: TIMEOUT_MS,
  LLM_MAX_RETRIES: 0,
  TOPIC_GENERATION_TIMEOUT_MS: TIMEOUT_MS,
  CORRECTION_ANALYSIS_TIMEOUT_MS: TIMEOUT_MS,
};
const http = { send: ({ url, ...init }) => fetch(url, init) };
const grammar = new HttpGrammarChecker(http, config);
if (!(await grammar.check('She go home.', AbortSignal.timeout(TIMEOUT_MS)))) {
  console.log('without the grammar model');
}
const analyser = new MistakeAnalyser(
  createStructuredLlm(config),
  PromptBundle.load(),
  grammar,
  config,
);
for (const withQuestion of [false, true]) {
  const total = { wrong: 0, corrected: 0, right: 0, touched: 0 };
  const times = [];
  for (const [question, answer, words] of ANSWERS) {
    const started = Date.now();
    const { mistakes } = await analyser.analyse(
      answer,
      'A2',
      [],
      withQuestion ? question : undefined,
    );
    times.push(Date.now() - started);
    // The card must put one of the right words in.
    const fixed = mistakes.some(({ corrected }) =>
      words?.split(' ').some((word) => corrected.toLowerCase().split(/\W+/).includes(word)),
    );
    total[words ? 'wrong' : 'right'] += 1;
    total.corrected += words ? fixed : 0;
    total.touched += words ? 0 : mistakes.length > 0;
    if (words ? !fixed : mistakes.length > 0) {
      const cards = mistakes.map(({ corrected }) => corrected).join(' / ');
      console.log(`  ${words ? 'missed' : 'touched'}: ${question} | ${answer} => ${cards || '-'}`);
    }
  }
  const medianMs = times.sort((a, b) => a - b)[times.length >> 1];
  console.log(JSON.stringify({ withQuestion, ...total, medianMs }));
}
