import type { CefrLevel } from '@echo-lingo/contracts';

import { countWords } from '../reports/fluency-metrics';

import type { PromptBundle } from './prompt-bundle';
import { promptSections } from './prompt-sections';

const STORY_LENGTH: Partial<Record<CefrLevel, string>> = { A1: '5 or 6', A2: '8 to 10' };

/** The shortest sentences that the level rules of the prompt allow, in words on average. */
const MIN_SENTENCE_WORDS: Partial<Record<CefrLevel, number>> = { B1: 9, B2: 13, C1: 16, C2: 16 };

/** A model drifts to short, easy sentences while a talk goes on, and copies its own last reply. */
function isTooSimple(level: CefrLevel, reply: string): boolean {
  const sentences = reply
    .split(/(?<=[.!?…]["”)]?)\s+/)
    .filter((sentence) => /\p{L}/u.test(sentence));
  return (
    sentences.length > 0 && countWords(reply) / sentences.length < (MIN_SENTENCE_WORDS[level] ?? 0)
  );
}

/**
 * The few rules a small model forgets when they stand only at the top of a long instruction: how to speak
 * at this level, what this one reply does and that the last one was too simple. It goes right under the learner's message.
 */
export function turnNote(
  bundle: PromptBundle,
  level: CefrLevel,
  move: string,
  lastReply = '',
): string {
  const { intro, section } = promptSections(bundle.part('turn-note'));
  return intro
    .replace('{{level}}', () => level)
    .replace('{{levelRule}}', () => section(level))
    .replace('{{reminder}}', () => (isTooSimple(level, lastReply) ? section('too-simple') : ''))
    .replace('{{move}}', () => section(move))
    .replace('{{storyLength}}', () => STORY_LENGTH[level] ?? '10 to 15')
    .replace(/\s+/g, ' ')
    .replace(' )', ')');
}
