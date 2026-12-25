/**
 * T061: what the partner says when it could not understand a recording (FR-009). Fixed phrases,
 * not model output: the request is instant, costs no model call, can never answer invented
 * words (SC-006), and speech-svc keeps their audio in its cache. Each is at most two short
 * sentences and never blames the learner.
 */
export const REPEAT_PHRASES: readonly string[] = [
  "Sorry, I didn't catch that. Could you say it again?",
  "Hmm, I couldn't quite hear you. Could you repeat that?",
  "I'm sorry, could you say that one more time?",
  'Oops, that was a little unclear for me. Could you try again?',
  'Sorry, I missed that. Would you mind saying it again?',
  "I didn't quite get that. Could you say it once more?",
];

/** After three misses in a row (FR-009): a hint about the microphone, or typing instead. */
export const MOVE_CLOSER_PHRASE =
  "I'm having trouble hearing you. Try moving closer to the microphone, or type your message instead.";

/** Consecutive misses that switch to `MOVE_CLOSER_PHRASE`. */
export const CLOSER_AFTER_ATTEMPTS = 3;

/**
 * The phrase for the `attempts`-th miss in a row. Below three it is picked at random but never
 * the one used last time, so two requests in a row do not sound the same.
 */
export function pickRepeatPhrase(
  attempts: number,
  previous?: string,
  random: () => number = Math.random,
): string {
  if (attempts >= CLOSER_AFTER_ATTEMPTS) return MOVE_CLOSER_PHRASE;
  const choices = REPEAT_PHRASES.filter((phrase) => phrase !== previous);
  return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))] ?? '';
}
