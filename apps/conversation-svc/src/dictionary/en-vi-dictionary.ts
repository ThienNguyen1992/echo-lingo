import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

/** The same place from `src/dictionary` (tests) and `dist/dictionary` (build); see SOURCES.md there. */
const FILE = join(__dirname, '..', '..', 'dictionary', 'en-vi.tsv.gz');
/** "verb: Quá khứ của go": another form of a word, whose own entries say the meaning. */
const FORM_OF = /của (?:động từ )?([a-z-]+)[.;)]?$/i;
const MAX_ENTRIES = 24;

let lines: Map<string, string> | undefined;

/** Read on the first use: 118,000 words take about 0.2 s and stay in memory as text. */
function dictionary(): Map<string, string> {
  lines ??= new Map(
    gunzipSync(readFileSync(FILE))
      .toString('utf8')
      .split('\n')
      .map((line) => {
        const [word = ''] = line.split('\t', 1);
        return [word, line.slice(word.length + 1)];
      }),
  );
  return lines;
}

const meaningsOf = (word: string) =>
  dictionary().get(word.toLowerCase())?.split('\t').filter(Boolean) ?? [];

/** What the dictionary says about a word and the word it is a form of: "noun: Bờ (sông, hồ…)". */
export function dictionaryEntries(word: string): string[] {
  const own = meaningsOf(word);
  const bases = new Set(own.flatMap((entry) => FORM_OF.exec(entry)?.[1] ?? []));
  return [...own, ...[...bases].flatMap(meaningsOf)]
    .filter((entry) => !FORM_OF.test(entry))
    .slice(0, MAX_ENTRIES);
}

const ENDINGS = ['s', 'es', 'd', 'ed', 'ing', 'r', 'er', 'st', 'est', 'ly'];

/**
 * Not an English word, and not a word with a wrong ending ("informations", "drived"): that is grammar.
 * Names count as misspelled too, so ask only about a word that was corrected.
 */
export function isMisspelled(word: string): boolean {
  const written = word.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  const known = (text: string) => dictionary().has(text);
  // Letters and hyphens only: "hasn't" and "go to" are not in the dictionary and are no spelling mistakes.
  if (!/^[\p{L}-]+$/u.test(written) || written.split('-').every(known)) return false;
  return !ENDINGS.some((end) => {
    if (!written.endsWith(end)) return false;
    const stem = written.slice(0, -end.length);
    // "hav(ing)", "famil(ies)", "chatt(ing)", but not "approximat(ly)"
    const withE = /^[ei]/.test(end) ? `${stem}e` : stem;
    return [stem, withE, stem.replace(/i$/, 'y'), stem.replace(/(.)\1$/, '$1')].some(known);
  });
}
