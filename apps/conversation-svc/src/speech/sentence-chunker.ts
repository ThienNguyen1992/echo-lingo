/** A sentence shorter than this is joined to the next one (no choppy "Oh!" clips). */
export const MIN_SENTENCE_CHARS = 12;
/** A sentence longer than this is cut at its last comma or space so speech can start sooner. */
export const MAX_SENTENCE_CHARS = 220;

const ABBREVIATIONS = new Set([
  'mr.',
  'mrs.',
  'ms.',
  'dr.',
  'st.',
  'vs.',
  'etc.',
  'e.g.',
  'i.e.',
  'a.m.',
  'p.m.',
  'u.s.',
]);
const TERMINATORS = '.?!…';
const CLOSERS = '"\'”’)]';
const OPENERS = /[\p{L}"'“‘(]/u;

/**
 * Turns the stream of text pieces of a reply into whole sentences (research R6). Pure and
 * synchronous: `push` returns the sentences completed by the new piece, `flush` the rest at the
 * end of the stream.
 *
 * A sentence ends at `.`, `?`, `!` or `…` followed by whitespace and a letter or quote, except
 * after a known abbreviation ("Mr.", "e.g."), inside a number ("3.5") or in a `...` ellipsis.
 * A boundary is only decided once the character after the whitespace has arrived, so a piece
 * that ends in the middle of a word or of "3." never splits a sentence wrongly.
 */
export class SentenceChunker {
  private buffer = '';
  /** A short sentence waiting for the next one. */
  private carry = '';

  push(text: string): string[] {
    this.buffer += text;
    const out: string[] = [];
    for (;;) {
      const end = this.nextBoundary();
      if (end === null) break;
      this.take(this.buffer.slice(0, end), out);
      this.buffer = this.buffer.slice(end).trimStart();
    }
    while (this.buffer.length > MAX_SENTENCE_CHARS) {
      const cut = cutPoint(this.buffer);
      this.take(this.buffer.slice(0, cut), out);
      this.buffer = this.buffer.slice(cut).trimStart();
    }
    return out;
  }

  /** The end of the stream: whatever is left, joined with a waiting short sentence, is the last one. */
  flush(): string[] {
    const rest = [this.carry, this.buffer.trim()].filter(Boolean).join(' ');
    this.buffer = '';
    this.carry = '';
    const out: string[] = [];
    let remaining = rest;
    while (remaining.length > MAX_SENTENCE_CHARS) {
      const cut = cutPoint(remaining);
      out.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trimStart();
    }
    if (remaining) out.push(remaining);
    return out;
  }

  private take(raw: string, out: string[]): void {
    const sentence = [this.carry, raw.trim()].filter(Boolean).join(' ');
    if (!sentence) return;
    if (sentence.length < MIN_SENTENCE_CHARS) {
      this.carry = sentence;
      return;
    }
    this.carry = '';
    out.push(sentence);
  }

  /** Index just after the first complete sentence in the buffer, or null when none is complete yet. */
  private nextBoundary(): number | null {
    const text = this.buffer;
    let i = 0;
    while (i < text.length) {
      if (!TERMINATORS.includes(text.charAt(i))) {
        i += 1;
        continue;
      }
      const candidate = candidateAt(text, i);
      if (candidate === 'wait') return null;
      if (candidate.boundary) return candidate.end;
      i = candidate.end;
    }
    return null;
  }
}

type Candidate = 'wait' | { boundary: boolean; end: number };

/** Looks at the run of marks starting at `start` and decides if a sentence ends there. */
function candidateAt(text: string, start: number): Candidate {
  const marksEnd = skip(text, start, TERMINATORS);
  const end = skip(text, marksEnd, CLOSERS);
  let next = end;
  while (next < text.length && /\s/.test(text.charAt(next))) next += 1;
  if (next >= text.length) return 'wait'; // the next character has not arrived yet
  const run = text.slice(start, marksEnd);
  const startsSentence = next > end && OPENERS.test(text.charAt(next));
  const notAnEnd = /^\.{3,}$/.test(run) || (run === '.' && isAbbreviation(text.slice(0, marksEnd)));
  return { boundary: startsSentence && !notAnEnd, end };
}

/** Index of the first character at or after `from` that is not one of `chars`. */
function skip(text: string, from: number, chars: string): number {
  let at = from;
  while (at < text.length && chars.includes(text.charAt(at))) at += 1;
  return at;
}

function isAbbreviation(untilDot: string): boolean {
  const word = /(?:^|\s)([\p{L}]+(?:\.[\p{L}]+)*\.)$/u.exec(untilDot)?.[1];
  return word !== undefined && ABBREVIATIONS.has(word.toLowerCase());
}

/** Where to cut a long text: after the last comma, else at the last space, before the limit. */
function cutPoint(text: string): number {
  const head = text.slice(0, MAX_SENTENCE_CHARS);
  const comma = head.lastIndexOf(',');
  if (comma >= MIN_SENTENCE_CHARS) return comma + 1;
  const space = head.lastIndexOf(' ');
  return space >= MIN_SENTENCE_CHARS ? space : MAX_SENTENCE_CHARS;
}
