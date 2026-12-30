/** Letters, with an apostrophe or a hyphen only inside a word. */
const WORD = /(\p{L}+(?:['’-]\p{L}+)*)/u;
/** What the lookup accepts (`WordMeaningRequest`): a Vietnamese word with a diacritic is not English. */
const ENGLISH = /^[A-Za-z'’-]{1,60}$/;

/** A text in pieces that join back to it; the English words are the ones a learner can tap. */
export function tappableWords(text: string): { text: string; word: boolean }[] {
  return text
    .split(WORD)
    .map((piece, index) => ({ text: piece, word: index % 2 === 1 && ENGLISH.test(piece) }))
    .filter((piece) => piece.text);
}
