/**
 * Text from a learner, a document or an outside service (a video title, a photo description) as data
 * for the model (FR-009, FR-026). One place for the rules, so no prompt cleans it in its own way.
 */

// Line breaks and tabs stay here; `quoteLine` turns them into spaces.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g;

/** For a `"""` block of its own: may have several lines, but cannot close the block. */
export function quoteBlock(text: string): string {
  return (
    text
      .replace(CONTROL_CHARS, ' ')
      // Three or more in a row, so a longer run cannot leave a closing `"""` behind.
      .replace(/"{3,}/g, (quotes) => quotes.split('').join(' '))
      .replace(/`/g, ' ')
      .trim()
  );
}

/** For one line of a list: a line break cannot start a line that looks like somebody else's words. */
export function quoteLine(text: string, max?: number): string {
  return quoteBlock(text).replace(/\s+/g, ' ').slice(0, max);
}

/** In quote marks, with none inside, so the text cannot end its own quote. */
export function quoted(text: string, max?: number): string {
  return `"${quoteLine(text.replaceAll('"', ''), max)}"`;
}
