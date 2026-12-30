#!/usr/bin/env node
// Makes the English–Vietnamese dictionary of conversation-svc from the Vietnamese Wiktionary (CC BY-SA, see
// apps/conversation-svc/dictionary/SOURCES.md).
//   Get https://kaikki.org/dictionary/downloads/vi/vi-extract.jsonl.gz (34 MB) and data/verb-form-vocab.txt of
//   https://github.com/grammarly/gector (5 MB), and run
//   node scripts/build-en-vi-dictionary.mjs <vi-extract.jsonl.gz> <verb-form-vocab.txt>
// Every line: the word, a tab, then its meanings with a tab between them, the kind of word before each one.
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip, gzipSync } from 'node:zlib';

const OUT = 'apps/conversation-svc/dictionary/en-vi.tsv.gz';
const [MAX_MEANINGS, MAX_LENGTH] = [16, 120];

const lines = createInterface({
  input: createReadStream(process.argv[2]).pipe(createGunzip()),
  crlfDelay: Infinity,
});
const words = new Map();
for await (const line of lines) {
  const { lang_code: language, word, pos, senses } = JSON.parse(line);
  if (language !== 'en' || !/^[a-z][a-z' -]*$/i.test(word)) continue;
  const meanings = words.get(word.toLowerCase()) ?? new Set();
  for (const { glosses = [] } of senses) {
    const text = glosses.join(' ').replace(/\s+/g, ' ').trim();
    if (text && meanings.size < MAX_MEANINGS) meanings.add(`${pos}: ${text.slice(0, MAX_LENGTH)}`);
  }
  if (meanings.size > 0) words.set(word.toLowerCase(), meanings);
}

// Wiktionary has no entry for some common words and forms ("eat", "made"). Without them they would count as misspelled.
const levels = JSON.parse(readFileSync('scripts/cefr-words.json', 'utf8'));
delete levels.source;
const verbForms = readFileSync(process.argv[3], 'utf8').match(/[a-z]+(?=[_:])/g);
for (const word of [...Object.values(levels).join(' ').split(' '), ...verbForms]) {
  if (!words.has(word.toLowerCase())) words.set(word.toLowerCase(), new Set());
}
const text = [...words]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([word, meanings]) => [word, ...meanings].join('\t'))
  .join('\n');
writeFileSync(OUT, gzipSync(text, { level: 9 }));
console.log(`${words.size} words, ${text.length} characters`);
