import type { CefrLevel } from '@echo-lingo/contracts';

/** How the learner is doing in this turn, read from what they said now and one turn before. */
export interface LearnerState {
  /** Nothing was said before this turn. */
  starting: boolean;
  /** Bad news now, or one turn ago when they ask for nothing else since. */
  sad: boolean;
  /** "Tell me more." */
  wantsStory: boolean;
  /** Does not know what to say, or gave two very short answers in a row. */
  stuck: boolean;
  /** One very short answer. */
  brief: boolean;
  /** Asked the partner something. */
  asks: boolean;
  /** Only asked their own topic back: "What about you?" */
  asksBack: boolean;
  /** Just began to tell a lot, and asked nothing. */
  eager: boolean;
}

const WANTS_STORY = /\btell me (more|a story|about)\b/i;
/** shortcut: word lists, so sad or stuck learners who use other words get the usual reply; the model's own judgement when that hurts. */
const SAD =
  /\b(died|dead|death|passed away|funeral|cancer|(?:is|was|am|are|were|been|went|taken) (?:in|to) (?:the )?hospital|accident|failed|fired|broke up|divorced?|depress(ed|ion)|lonely|crying|cried|sad|suicid\w*|kill myself|miss (him|her|them))\b/i;
const ASKS_BACK = /\b(what|how) about (you|yours)\s*\?/i;
const STUCK =
  /\b(don['’]?t know|do not know|no idea|not sure|nothing|can['’]?t (explain|say)|hard to (say|explain)|forgot the word)\b/i;
/** "I don't know why my brother left so early…" is a story, not a learner who is stuck. */
const STUCK_MAX_WORDS = 8;
const BRIEF_MAX_WORDS = 3;
/** About twice an ordinary message of the level (our choice, not from the CEFR). */
const EAGER_WORDS: Record<CefrLevel, number> = { A1: 12, A2: 18, B1: 25, B2: 35, C1: 45, C2: 45 };

const countWords = (text: string) => text.match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu)?.length ?? 0;

const isBrief = (text: string) => countWords(text) <= BRIEF_MAX_WORDS;
const hasNoWords = (text: string) => STUCK.test(text) && countWords(text) <= STUCK_MAX_WORDS;

const isSad = (input: string, before: string) =>
  SAD.test(input) || (SAD.test(before) && !input.includes('?') && !WANTS_STORY.test(input));

/** `before` is what the learner said the turn before; empty when nothing was. */
export function learnerState(level: CefrLevel, input: string, before = ''): LearnerState {
  const asks = input.includes('?');
  const brief = isBrief(input) && !asks;
  const starting = before === '';
  const isEager = (text: string) => countWords(text) >= EAGER_WORDS[level];
  return {
    starting,
    sad: isSad(input, before),
    wantsStory: WANTS_STORY.test(input),
    stuck: !asks && (hasNoWords(input) || (brief && !starting && isBrief(before))),
    brief,
    asks,
    asksBack: ASKS_BACK.test(input),
    // Only the first long message: always a curious question back is as dull as always praise.
    eager: isEager(input) && !isEager(before) && !asks,
  };
}
