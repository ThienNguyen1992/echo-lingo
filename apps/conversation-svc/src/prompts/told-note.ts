import { quoted } from '../common/quote-data';
import type { ChatTurn } from '../llm/llm-provider';

import type { PromptBundle } from './prompt-bundle';

const TOLD_MAX = 300;
/** "What is my cat's name?", "How old am I?", "What did the doctor tell me?", "Do you remember …?" */
const ABOUT_SELF =
  /\bremember\b.*\?|\b(what|when|where|who|which|how|why)\b.*\b(my|our|(am|was|do|did|have|will) i|(are|were|do|did|have|will) we|did .* (me|us))\b.*\?/i;
/** "What should I cook for my mother?" and "How do I get there?" ask for help, not for something said before. */
const WANTS_HELP =
  /\b(should|could|can|would|might|your|you (think|like|feel|suggest|recommend)|how do (i|we)|what do i do|why (is|are) my)\b/i;

/** True for a question of the learner whose answer is something they said themselves. */
export const asksAboutSelf = (input: string): boolean =>
  ABOUT_SELF.test(input) && !WANTS_HELP.test(input);

/** All the learner said in this talk, for such a question: a small model forgets it, or invents an answer. */
export function toldNote(bundle: PromptBundle, history: readonly ChatTurn[]): string {
  const told = history
    .filter(({ role }) => role === 'learner')
    .map(({ text }) => `- ${quoted(text, TOLD_MAX)}`);
  return bundle.part('told-note').replace('{{told}}', () => told.join('\n') || '- nothing yet');
}
