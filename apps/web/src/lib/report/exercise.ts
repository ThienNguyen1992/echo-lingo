/**
 * Pure helpers of the report exercises (feature 010): checking a listening answer at once and which
 * target phrases a typed answer uses. Nothing here is stored or sent. No imports, so `node --test`
 * loads it standalone.
 */

export interface ListeningQuestion {
  correctIndex: number;
  options: readonly string[];
}

/** True when `chosen` is the right option; any other value (out of range, not a whole number) is wrong. */
export function isCorrectAnswer(question: ListeningQuestion, chosen: number): boolean {
  return (
    Number.isInteger(chosen) &&
    chosen >= 0 &&
    chosen < question.options.length &&
    chosen === question.correctIndex
  );
}

export interface ListeningScore {
  answered: number;
  correct: number;
  total: number;
}

/** How many questions are answered and right so far; `answers[i]` is the option chosen for question `i`. */
export function listeningScore(
  questions: readonly ListeningQuestion[],
  answers: readonly (number | undefined)[],
): ListeningScore {
  let answered = 0;
  let correct = 0;
  questions.forEach((question, index) => {
    const chosen = answers[index];
    if (chosen === undefined) return;
    answered += 1;
    if (isCorrectAnswer(question, chosen)) correct += 1;
  });
  return { answered, correct, total: questions.length };
}

/** Lower case, one space between words, no punctuation at the ends and no curly quotes. */
export function normalisePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,!?;:"'()-]+|[\s.,!?;:"'()-]+$/g, '');
}

export interface TargetUse {
  phrase: string;
  used: boolean;
}

/** Which of the target phrases occur in the learner's typed answer (a plain check, not a score). */
export function targetsUsed(answer: string, targets: readonly string[]): TargetUse[] {
  const said = ` ${normalisePhrase(answer)
    .replace(/[.,!?;:"()]/g, ' ')
    .replace(/\s+/g, ' ')} `;
  return targets.map((phrase) => {
    const key = normalisePhrase(phrase)
      .replace(/[.,!?;:"()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { phrase, used: key.length > 0 && said.includes(` ${key} `) };
  });
}

/** What the retry area says about the tries that are left (0 to 3). */
export function retriesText(retriesLeft: number): string {
  if (retriesLeft <= 0) return 'Đã hết lượt thử lại cho báo cáo này.';
  return `Còn ${retriesLeft} lần thử lại.`;
}

export function canRetry(retriesLeft: number): boolean {
  return Number.isInteger(retriesLeft) && retriesLeft > 0;
}
