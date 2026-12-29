import { Logger } from '@nestjs/common';

import { ExplanationChecker, explainsSomething } from '../src/explanations/explanation-checker';
import { LlmError } from '../src/llm/llm-provider';
import { StructuredLlm } from '../src/llm/structured-llm';
import type { StructuredRequest } from '../src/llm/structured-llm';
import type { SessionRecord } from '../src/persistence/records';
import { PromptBundle } from '../src/prompts/prompt-bundle';
import { CheckExplanationStep } from '../src/turns/steps/check-explanation.step';
import { newTurnContext } from '../src/turns/turn-step';
import type { TurnEmitter } from '../src/turns/turn-step';

// The second reading of a reply that explains a word, on a scripted model; no network.

const ASKED = 'Từ keo kiệt trong tiếng Anh là gì?';
const WRONG = '"Bí kíp" trong tiếng Anh là "thrifty". Are you thrifty?';
const RIGHT_LINE = '"Keo kiệt" trong tiếng Anh là "stingy".';
const bundle = PromptBundle.load();

class ScriptedLlm extends StructuredLlm {
  readonly requests: StructuredRequest[] = [];
  constructor(private readonly answer: (signal: AbortSignal) => Promise<unknown>) {
    super();
  }
  generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown> {
    this.requests.push(request);
    return this.answer(signal);
  }
}

const verdict = (wrong: boolean, correctionVi: string | null) => () =>
  Promise.resolve({ asked: 'keo kiệt', answer: 'stingy', wrong, correctionVi });

async function run(
  answer: (signal: AbortSignal) => Promise<unknown>,
  {
    input = ASKED,
    reply = WRONG,
    stop = new AbortController(),
    failure = undefined as unknown,
  } = {},
) {
  const llm = new ScriptedLlm(answer);
  const deltas: string[] = [];
  const context = newTurnContext({
    session: { turnCount: 0 } as SessionRecord,
    body: undefined,
    signal: stop.signal,
    emit: { delta: (text: string) => void deltas.push(text) } as unknown as TurnEmitter,
  });
  context.input = input;
  context.replyText = reply;
  context.failure = failure;
  const next = jest.fn(() => Promise.resolve());
  const checker = new ExplanationChecker(llm, bundle, { CORRECTION_ANALYSIS_TIMEOUT_MS: 50 });
  await new CheckExplanationStep(checker).handle(context, next);
  expect(next).toHaveBeenCalledTimes(1);
  return { llm, deltas, reply: context.replyText };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation();
  jest.spyOn(Logger.prototype, 'warn').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

describe('CheckExplanationStep', () => {
  it('adds the right answer under a wrong explanation, on the page and in the stored reply', async () => {
    const { llm, deltas, reply } = await run(verdict(true, RIGHT_LINE));
    expect(deltas).toEqual([`\n\nSửa lại: ${RIGHT_LINE}`]);
    expect(reply).toBe(`${WRONG}\n\nSửa lại: ${RIGHT_LINE}`);
    expect(llm.requests[0]?.purpose).toBe('explanation_check');
    expect(llm.requests[0]?.input).toContain('keo kiệt');
  });

  it('leaves a right explanation alone', async () => {
    const { deltas, reply } = await run(verdict(false, RIGHT_LINE));
    expect(deltas).toEqual([]);
    expect(reply).toBe(WRONG);
  });

  it.each([
    ['no correction', verdict(true, null)],
    ['Chinese letters in it', verdict(true, '"Keo kiệt" là "stingy" 吝啬.')],
    ['a correction that is too long', verdict(true, 'là '.repeat(200))],
    ['another shape', () => Promise.resolve({ ok: true })],
    ['a failure of the model', () => Promise.reject(new LlmError('unavailable', 'down'))],
    [
      'no answer in time',
      (signal: AbortSignal) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('late'))),
        ),
    ],
  ])('keeps the reply as it is on %s', async (_, answer) => {
    const { deltas, reply } = await run(answer);
    expect(deltas).toEqual([]);
    expect(reply).toBe(WRONG);
  });

  it('does not ask about small talk, a stopped reply or a failed one', async () => {
    const stop = new AbortController();
    stop.abort();
    const talk = { input: 'I went to the beach.', reply: 'Nice! Did you swim?' };
    for (const options of [talk, { stop }, { failure: new Error('cut') }]) {
      const { llm, deltas } = await run(verdict(true, RIGHT_LINE), options);
      expect(llm.requests).toHaveLength(0);
      expect(deltas).toEqual([]);
    }
  });
});

describe('explainsSomething', () => {
  it.each([
    ['What does "overwhelmed" mean?', 'It means very stressed.'],
    ['How do you say tiết kiệm?', 'You say "save".'],
    ['I do not get it.', '"Reluctant" nghĩa là miễn cưỡng. Are you reluctant?'],
  ])('yes: %s', (learner, reply) => expect(explainsSomething(learner, reply)).toBe(true));

  it.each([
    ['Hôm qua mình đi biển.', 'Oh, you went to the beach? Was it fun?'],
    ['I mean, I ate phở.', 'Phở is delicious! Where did you eat it?'],
  ])('no: %s', (learner, reply) => expect(explainsSomething(learner, reply)).toBe(false));
});
