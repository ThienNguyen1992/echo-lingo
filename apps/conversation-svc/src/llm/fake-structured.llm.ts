import { setTimeout as sleep } from 'node:timers/promises';

import { TOPIC_REFUSALS } from '@echo-lingo/contracts';

import { fakeAnalysis } from './fake-analysis';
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

const LEVEL_LINE = /^Level: (A1|A2|B1|B2|C1)$/m;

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
    return request.purpose === 'correction_analysis'
      ? fakeAnalysis(request.input)
      : topicAnswer(request, text);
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
