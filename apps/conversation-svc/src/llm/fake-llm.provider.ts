import { setTimeout as sleep } from 'node:timers/promises';

import { imageTalkText } from './fake-image-talk';
import { fakeRecall } from './fake-memory-facts';
import { FAKE_LOOK, lookAt, ownPhotoText } from './fake-pictures';
import { FOLLOW_UP_MARK, scriptedToolStep, textAfterTool } from './fake-tools';
import { LlmError, LlmProvider } from './llm-provider';
import type { LlmEvent, LlmPicture, LlmRequest, LlmToolCall } from './llm-provider';

export interface FakeLlmOptions {
  /** Pause between text pieces (ms). `trigger:slow` and "long story" use `slowDelayMs`. */
  delayMs?: number;
  slowDelayMs?: number;
}

interface FakePlan {
  text: string;
  slow: boolean;
  call?: LlmToolCall;
}

/** The fake's follow-up question after a watched video (no claim about the video). */
export const FAKE_FOLLOW_UP = 'What surprised you most about it? How did it make you feel?';

export const FAKE_OPENER = "Hi, I'm Sam! It's nice to meet you. How's your day going so far?";
const FAKE_REPLY = "That sounds interesting! I'd love to hear more. What happened next?";
const FAKE_LONG_REPLY =
  'Oh, I love stories! Once upon a time, a young traveller arrived in a small town by the sea. ' +
  'Every morning she walked to the market, bought fresh bread and talked to the fishermen. ' +
  'One day an old man told her about a hidden beach behind the hills. What would you do next?';
const FAKE_RECAST =
  'Oh, you went to the market with your mom yesterday? That sounds lovely. What did you buy?';

/** Words a test can send to make the fake partner fail in a given way. */
export const FAKE_TRIGGERS = {
  UNAVAILABLE: 'trigger:unavailable',
  RATE_LIMITED: 'trigger:rate_limited',
  BLOCKED: 'trigger:blocked',
  /** Some text, then the model fails (stored as a stopped reply). */
  FAIL_AFTER_TEXT: 'trigger:fail_after_text',
  SLOW: 'trigger:slow',
} as const;

/**
 * Scripted partner for tests, CI and local runs without a key (`LLM_PROVIDER=fake`, constitution
 * Principle III/VI). Deterministic: an opener, a gentle recast for "Yesterday I go …", a long slow
 * story to try Stop, trigger words for each failure, otherwise a short reply ending with a question.
 */
export class FakeLlmProvider extends LlmProvider {
  private readonly delayMs: number;
  private readonly slowDelayMs: number;
  /** The pictures each request was given, in order (feature 007): tests read what the model was shown. */
  readonly picturesSeen: Array<LlmPicture[] | undefined> = [];

  constructor({ delayMs = 0, slowDelayMs = 150 }: FakeLlmOptions = {}) {
    super();
    this.delayMs = delayMs;
    this.slowDelayMs = slowDelayMs;
  }

  async *streamChat(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    const last = request.history.at(-1)?.text.toLowerCase() ?? '';
    this.picturesSeen.push(request.pictures);
    if (request.purpose === 'reply') failOnTrigger(last);
    const { text, slow, call } = this.plan(request, last);
    const pause = slow ? this.slowDelayMs : this.delayMs;
    // fail_after_text: three pieces, then the model fails.
    const failAfter = last.includes(FAKE_TRIGGERS.FAIL_AFTER_TEXT) ? 3 : Infinity;
    for (const [index, piece] of chunks(text).entries()) {
      if (index >= failAfter) throw new LlmError('unavailable', 'fake model failed mid-reply');
      if (!(await pauseUnlessAborted(pause, signal))) return;
      yield { type: 'text', text: piece };
    }
    if (call) yield { type: 'tool_call', call };
    yield { type: 'done', finishReason: 'stop', usage: { promptTokens: 0, outputTokens: 0 } };
  }

  /** What to say, how slowly, and which tool to call afterwards (feature 006). */
  private plan(request: LlmRequest, last: string): FakePlan {
    if (last.includes(FOLLOW_UP_MARK)) {
      // A title carrying the slow trigger makes the question slow, so a test can Stop it.
      const slow = request.systemInstruction.toLowerCase().includes(FAKE_TRIGGERS.SLOW);
      return { text: FAKE_FOLLOW_UP, slow };
    }
    if (last.includes(FAKE_LOOK)) return { text: lookAt(request.pictures), slow: false };
    if (request.toolResult) {
      const { call, result } = request.toolResult;
      return { text: textAfterTool(result, call, request.pictures), slow: false };
    }
    const photo = ownPhotoText(request, last);
    if (photo !== null) return { text: photo, slow: false };
    const tool = scriptedToolStep(request, last);
    if (tool) return { text: tool.text, slow: false, call: tool.call };
    const talk = imageTalkText(request, last);
    if (talk !== null) return { text: talk, slow: false };
    const recall = fakeRecall(request, last);
    if (recall !== null) return { text: recall, slow: false };
    return this.script(request.purpose, last);
  }

  private script(purpose: LlmRequest['purpose'], last: string): { text: string; slow: boolean } {
    if (purpose === 'opener') return { text: FAKE_OPENER, slow: false };
    if (last.includes('long story') || last.includes(FAKE_TRIGGERS.SLOW)) {
      return { text: FAKE_LONG_REPLY, slow: true };
    }
    if (/\byesterday\b/.test(last) && /\bi go\b/.test(last))
      return { text: FAKE_RECAST, slow: false };
    return { text: FAKE_REPLY, slow: false };
  }
}

function failOnTrigger(last: string): void {
  if (last.includes(FAKE_TRIGGERS.UNAVAILABLE)) {
    throw new LlmError('unavailable', 'fake model unavailable', { transient: true });
  }
  if (last.includes(FAKE_TRIGGERS.RATE_LIMITED)) {
    throw new LlmError('rate_limited', 'fake model rate limited', { transient: true });
  }
  if (last.includes(FAKE_TRIGGERS.BLOCKED)) throw new LlmError('blocked', 'fake model blocked');
}

/** Waits `ms` (cut short by an abort); `false` when the request was aborted. */
async function pauseUnlessAborted(ms: number, signal: AbortSignal): Promise<boolean> {
  if (ms > 0 && !signal.aborted) await sleep(ms, undefined, { signal }).catch(() => undefined);
  return !signal.aborted;
}

/** Two words per piece, keeping the spaces, so the text grows like a real stream. */
function chunks(text: string): string[] {
  const words = text.match(/\S+\s*/g) ?? [];
  const pieces: string[] = [];
  for (let i = 0; i < words.length; i += 2) pieces.push(words.slice(i, i + 2).join(''));
  return pieces;
}
