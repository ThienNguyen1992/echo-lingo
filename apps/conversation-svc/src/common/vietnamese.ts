const VIETNAMESE_LETTERS = /[àáâãèéêìíòóôõùúýăđĩũơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

/** Chinese, Japanese and Korean letters: a small local model slips into them. */
export const OTHER_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** True when the text has at least one letter that only Vietnamese uses (a diacritic). */
export function hasVietnameseLetters(text: string): boolean {
  return VIETNAMESE_LETTERS.test(text);
}

/**
 * True when at least half of the words carry Vietnamese letters: a Vietnamese sentence that quotes an
 * English word, not an English sentence that names one Vietnamese dish.
 */
export function isMostlyVietnamese(sentence: string): boolean {
  const words = sentence.match(/\p{L}+/gu) ?? [];
  return words.length > 0 && words.filter(hasVietnameseLetters).length * 2 >= words.length;
}
