import { setTimeout as sleep } from 'node:timers/promises';

import { TOPIC_REFUSALS } from '@echo-lingo/contracts';

import { fakeAnalysis } from './fake-analysis';
import { fakeMemoryFacts } from './fake-memory-facts';
import { LlmError } from './llm-provider';
import { StructuredLlm } from './structured-llm';
import type { StructuredRequest } from './structured-llm';

/** Words a test can put in the learner's text to script the fake (contracts/topics-api.md). */
export const FAKE_STRUCTURED_TRIGGERS = {
  /** `trigger:reject_violence`, `trigger:reject_not_a_situation`, …: refused for that reason. */
  REJECT: 'trigger:reject_',
  /** The model fails (not worth retrying). */
  FAIL: 'trigger:generation_fail',
  RATE_LIMITED: 'trigger:rate_limited',
  /** Answers only after `slowDelayMs` (to try the time budget). */
  SLOW: 'trigger:slow',
  /** Answers JSON of the wrong shape. */
  INVALID_SHAPE: 'trigger:invalid_shape',
} as const;

export interface FakeStructuredOptions {
  /** Wait of `trigger:slow`, in ms (default 30 s; the budget cuts it short). */
  slowDelayMs?: number;
}

/** The draft every ordinary request gets: a shop assistant scene, at the requested level. */
export const FAKE_TOPIC_DRAFT = {
  title: 'Returning a broken phone',
  summaryVi: 'Trả lại chiếc điện thoại bị hỏng ở cửa hàng.',
  category: 'situations',
  scenario: {
    partnerRole: 'a helpful shop assistant at a phone shop',
    learnerRole: 'a customer whose new phone stopped working',
    setting: 'The counter of a phone shop on a busy Saturday morning.',
    goals: ['Explain what is wrong with the phone', 'Ask for a refund or a new phone'],
  },
  targetWords: [
    { text: 'receipt', forms: [] },
    { text: 'refund', forms: [] },
    { text: 'warranty', forms: [] },
    { text: 'screen', forms: [] },
    { text: 'exchange', forms: [] },
    { text: 'buy', forms: ['bought'] },
  ],
} as const;

export const LEVEL_LINE = /^Level: (A1|A2|B1|B2|C1|C2)$/m;

/** The help every stuck learner gets from the fake model. */
export const FAKE_REPLY_HINT = {
  words: ['usually', 'on weekends', 'with my friends'],
  phrase: 'On weekends I usually…',
  example: 'On weekends I usually play football with my friends.',
} as const;

/** The meaning every tapped word gets from the fake model. */
export const FAKE_WORD_MEANING = {
  phrase: 'look forward to',
  meaningVi: 'mong đợi',
  example: 'I look forward to the weekend.',
} as const;

/** Fixed post-session feedback report returned by the fake model for deterministic tests (FB-06). */
export const FAKE_REPORT_ANALYSIS = {
  summary:
    'Bạn giữ nhịp hội thoại tốt và diễn đạt rõ ý chính. Lần tới hãy chú ý chia thì quá khứ ổn định hơn.',
  corrections: [
    {
      original: 'Yesterday I go to the supermarket.',
      corrected: 'Yesterday I went to the supermarket.',
      explanationVi: 'Dùng quá khứ đơn (went) cho sự việc đã xảy ra hôm qua.',
      type: 'grammar' as const,
      category: 'tense' as const,
    },
  ],
  vocabulary: [
    {
      phrase: 'fresh produce',
      meaningVi: 'nông sản tươi sống',
      example: 'I usually buy fresh produce at the morning market.',
    },
    {
      phrase: 'pick up',
      meaningVi: 'mua ghé / lấy nhanh',
      example: 'Could you pick up some milk on your way home?',
    },
  ],
  goodPhrases: [{ phrase: 'sounds like a plan', meaningVi: 'nghe hợp lý đấy' }],
} as const;

/**
 * Fixed practice answer of the fake model: it points at the first three partner turns (`P1` to `P3`)
 * and at the first learner turn (`L1`) for the first goal, which is how the program checks them.
 * The target phrases are the ones of `FAKE_REPORT_ANALYSIS`.
 */
export const FAKE_REPORT_PRACTICE = {
  listening: [1, 2, 3].map((n) => ({
    ref: `P${n}`,
    question: 'What is the partner talking about?',
    options: ['The topic of the talk', 'The weather', 'A holiday plan'],
    correctIndex: 0,
    hintVi: 'Nghe kỹ ý chính của câu.',
  })),
  speakAgain: {
    situation: 'You are at a market and want to buy food for a dinner with friends.',
    hintVi: 'Hãy nói bạn muốn mua gì và đã làm gì hôm qua.',
    targetPhrases: ['Yesterday I went to the supermarket.', 'fresh produce'],
  },
  goals: [
    { index: 0, reached: true, evidenceRef: 'L1', hintVi: null },
    { index: 1, reached: false, evidenceRef: null, hintVi: 'Hãy thử nói rõ hơn mục tiêu này.' },
  ],
} as const;

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): scripted structured model
 * for tests, CI and local runs without a key (`LLM_PROVIDER=fake`, Principle III/VI). Answers in
 * the shape TopicGenerator asks for: a draft (`topic_draft`) or an approval (`topic_review`), or a
 * refusal when the text holds a reject trigger. Records requests.
 */
export class FakeStructuredLlm extends StructuredLlm {
  readonly requests: StructuredRequest[] = [];
  private readonly slowDelayMs: number;

  constructor({ slowDelayMs = 30_000 }: FakeStructuredOptions = {}) {
    super();
    this.slowDelayMs = slowDelayMs;
  }

  async generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown> {
    this.requests.push(request);
    const text = request.input.toLowerCase();
    await this.scriptedFailure(text, signal);
    if (request.purpose === 'correction_analysis') return fakeAnalysis(request.input);
    if (request.purpose === 'report_analysis') return reportAnswer(text);
    if (request.purpose === 'report_practice') return practiceAnswer(text);
    if (request.purpose === 'memory_facts') return fakeMemoryFacts(request.input);
    if (request.purpose === 'reply_hint') return hintAnswer(text);
    if (request.purpose === 'word_meaning') return structuredClone(FAKE_WORD_MEANING);
    if (request.purpose === 'explanation_check') {
      return { asked: '', answer: '', wrong: false, correctionVi: null };
    }
    return topicAnswer(request, text);
  }

  /** The failures and the delay a trigger asks for (any purpose). */
  private async scriptedFailure(text: string, signal: AbortSignal): Promise<void> {
    if (text.includes(FAKE_STRUCTURED_TRIGGERS.FAIL)) {
      throw new LlmError('unavailable', 'scripted failure');
    }
    if (text.includes(FAKE_STRUCTURED_TRIGGERS.RATE_LIMITED)) {
      throw new LlmError('rate_limited', 'scripted rate limit');
    }
    if (text.includes(FAKE_STRUCTURED_TRIGGERS.SLOW)) {
      await sleep(this.slowDelayMs, undefined, { signal }).catch(() => undefined);
      if (signal.aborted) throw new LlmError('unavailable', 'aborted', { transient: true });
    }
  }
}

function hintAnswer(text: string): unknown {
  if (text.includes(FAKE_STRUCTURED_TRIGGERS.INVALID_SHAPE)) return { words: [] };
  return structuredClone(FAKE_REPLY_HINT);
}

/** The answer for a topic draft or review (feature 005). */
function topicAnswer(request: StructuredRequest, text: string): unknown {
  const reason = TOPIC_REFUSALS.find((r) =>
    text.includes(`${FAKE_STRUCTURED_TRIGGERS.REJECT}${r}`),
  );
  if (reason) return { ok: false, reason };
  if (text.includes(FAKE_STRUCTURED_TRIGGERS.INVALID_SHAPE)) {
    return { ok: true, draft: { title: 'x' } };
  }
  if (request.purpose === 'topic_review') return { ok: true };
  const level = LEVEL_LINE.exec(request.input)?.[1] ?? 'B1';
  return { ok: true, draft: { ...structuredClone(FAKE_TOPIC_DRAFT), level } };
}

/** Deterministic practice answer for `report_practice`; a trigger in the data can break its shape. */
function practiceAnswer(text: string): unknown {
  if (text.includes(FAKE_STRUCTURED_TRIGGERS.INVALID_SHAPE)) return { listening: 'not-an-array' };
  return structuredClone(FAKE_REPORT_PRACTICE);
}

/** Deterministic report answer for `report_analysis`, ignoring any injected prose in transcript data. */
function reportAnswer(text: string): unknown {
  if (text.includes(FAKE_STRUCTURED_TRIGGERS.INVALID_SHAPE)) {
    return { summary: '', corrections: 'not-an-array' };
  }
  return structuredClone(FAKE_REPORT_ANALYSIS);
}
