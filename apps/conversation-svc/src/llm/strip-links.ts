/** A link that has begun and is not closed yet, or the word still being written. */
const UNFINISHED = /\*?!?\[[^\]]*(?:\](?:\([^)]*\)?)?\S*)?$|\S+$/;
/** Longer than any link: an open bracket that never closes is ordinary text. */
const MAX_HELD = 400;

const strip = (text: string) =>
  text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\*?\[Source:[^\]]*\]\*?/gi, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\(\s*https?:\/\/[^\s)]*\s*\)/g, '')
    // The punctuation after a link stays.
    .replace(/https?:\/\/[^\s)\]]*[^\s)\].,!?;:*]/g, '');

/**
 * Takes links out of a streamed reply: a picture goes, `[label](url)` keeps its label, a bare URL goes.
 * The partner has no real link to give, so every link a local model writes is made up, and it would be
 * read aloud. `push` returns the text that is safe to send now, `end` the rest.
 */
export class LinkStripper {
  private held = '';

  push(piece: string): string {
    this.held += piece;
    const from = this.held.search(UNFINISHED);
    const cut = from < 0 || this.held.length - from > MAX_HELD ? this.held.length : from;
    const ready = this.held.slice(0, cut);
    this.held = this.held.slice(cut);
    return strip(ready);
  }

  end(): string {
    const rest = strip(this.held);
    this.held = '';
    return rest;
  }
}
