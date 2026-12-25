import type { SttWord } from '@echo-lingo/contracts';

/** Default English conversational filler words and short phrases (multi-word checked first). */
export const DEFAULT_FILLERS: readonly string[] = [
  'you know',
  'i mean',
  'kind of',
  'sort of',
  'actually',
  'basically',
  'um',
  'uh',
  'er',
  'ah',
  'hmm',
  'like',
];

export interface LearnerTurnInput {
  content: string;
  audioDurationMs?: number | null;
  words?: readonly SttWord[] | null;
}

export interface FluencyMetricsOptions {
  /** Custom filler list overriding `DEFAULT_FILLERS` when provided. */
  fillers?: readonly string[];
}

export interface FluencyMetrics {
  /** Speaking speed in words per minute across spoken turns, or `null` for typing-only sessions. */
  wordsPerMinute: number | null;
  /** Total occurrences of filler words/phrases across all learner turns. */
  fillerCount: number;
  /** Mean word count per learner turn (`0` when there are no turns). */
  avgTurnWords: number;
}

const WORD_RE = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

/** Counts lexical words in raw text, stripping punctuation and ignoring empty turns. */
export function countWords(text: string): number {
  const matches = text.match(WORD_RE);
  return matches ? matches.length : 0;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFillerMatcher(fillers: readonly string[]): RegExp | null {
  const normalised = fillers
    .map((phrase) => phrase.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (normalised.length === 0) return null;
  const parts = normalised.map((phrase) => escapeRegex(phrase).replace(/ /g, '\\s+'));
  return new RegExp(`(?<!\\p{L})(?:${parts.join('|')})(?!\\p{L})`, 'giu');
}

/** Counts filler occurrences in one text using case-insensitive letter boundaries. */
export function countFillers(text: string, fillers: readonly string[] = DEFAULT_FILLERS): number {
  const matcher = buildFillerMatcher(fillers);
  if (!matcher || !text.trim()) return 0;
  return text.match(matcher)?.length ?? 0;
}

function isValidWordTiming(word: SttWord): boolean {
  return Number.isFinite(word.start) && Number.isFinite(word.end) && word.end >= word.start;
}

function timestampSpanMs(words: readonly SttWord[] | null | undefined): number {
  const valid = words?.filter(isValidWordTiming) ?? [];
  if (valid.length === 0) return 0;
  const minStart = Math.min(...valid.map((w) => w.start));
  const maxEnd = Math.max(...valid.map((w) => w.end));
  const spanSec = maxEnd > minStart ? maxEnd - minStart : maxEnd;
  return spanSec > 0 ? spanSec * 1000 : 0;
}

function spokenTurnStats(
  turn: LearnerTurnInput,
  fallbackWords: number,
): { words: number; ms: number } {
  const timedMs = timestampSpanMs(turn.words);
  const clipMs =
    typeof turn.audioDurationMs === 'number' && turn.audioDurationMs > 0 ? turn.audioDurationMs : 0;
  const ms = timedMs > 0 ? timedMs : clipMs;
  if (ms <= 0) return { words: 0, ms: 0 };
  const timedWords = turn.words?.filter((w) => countWords(w.word) > 0).length ?? 0;
  return { words: timedWords > 0 ? timedWords : fallbackWords, ms };
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Computes pure-code fluency metrics (FB-03) from a session's learner messages:
 * - `wordsPerMinute`: spoken words / spoken minutes from STT word timestamps (fallback `audioDurationMs`),
 *   omitted (`null`) when there is no speech duration so typing-only sessions never divide by zero.
 * - `fillerCount`: case-insensitive count of configured fillers across all turns.
 * - `avgTurnWords`: average lexical word count across all learner turns.
 */
export function calculateFluencyMetrics(
  turns: readonly LearnerTurnInput[],
  options: FluencyMetricsOptions = {},
): FluencyMetrics {
  if (turns.length === 0) {
    return { wordsPerMinute: null, fillerCount: 0, avgTurnWords: 0 };
  }
  const fillers = options.fillers ?? DEFAULT_FILLERS;
  let totalWords = 0;
  let fillerCount = 0;
  let spokenWords = 0;
  let spokenMs = 0;

  for (const turn of turns) {
    const words = countWords(turn.content);
    totalWords += words;
    fillerCount += countFillers(turn.content, fillers);
    const spoken = spokenTurnStats(turn, words);
    spokenWords += spoken.words;
    spokenMs += spoken.ms;
  }

  return {
    wordsPerMinute: spokenMs > 0 ? roundOne((spokenWords * 60_000) / spokenMs) : null,
    fillerCount,
    avgTurnWords: roundOne(totalWords / turns.length),
  };
}
