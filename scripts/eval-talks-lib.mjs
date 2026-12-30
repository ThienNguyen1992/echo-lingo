// Counts how well a text fits a CEFR level (for eval-talks.mjs), with the words of cefr-words.json.
import { readFileSync } from 'node:fs';

const LISTED = ['A1', 'A2', 'B1', 'B2'];

/** Irregular forms with their base word in front; the list has base words only. */
const IRREGULAR = `be been being|become became|begin began begun|bite bit bitten|blow blew blown|break broke broken|
bring brought|build built|burn burnt|buy bought|catch caught|choose chose chosen|come came|cut cut|deal dealt|dig dug|
do does did done|draw drew drawn|dream dreamt|drink drank drunk|drive drove driven|eat ate eaten|fall fell fallen|
feed fed|feel felt|fight fought|find found|fly flew flown|forget forgot forgotten|forgive forgave forgiven|
freeze froze frozen|get got gotten|give gave given|go goes went gone gonna|grow grew grown|hang hung|have has had|
hear heard|hide hid hidden|hold held|keep kept|know knew known|lay laid|lead led|learn learnt|leave left|lend lent|
lie lay lain|light lit|lose lost|make made|mean meant|meet met|pay paid|ride rode ridden|ring rang rung|
rise rose risen|run ran|say said|see saw seen|sell sold|send sent|shake shook shaken|shine shone|shoot shot|
sing sang sung|sink sank sunk|sit sat|sleep slept|smell smelt|speak spoke spoken|spend spent|stand stood|
steal stole stolen|stick stuck|swim swam swum|take took taken|teach taught|tell told|think thought|throw threw thrown|
understand understood|wake woke woken|want wanna|wear wore worn|win won|write wrote written|man men|woman women|
child children|person people|foot feet|tooth teeth|mouse mice|life lives|knife knives|leaf leaves|wife wives|half halves|
good better best|bad worse worst|far further furthest|will wo|can cannot ca`;

const LEVEL_OF = new Map();
const words = JSON.parse(readFileSync(new URL('./cefr-words.json', import.meta.url), 'utf8'));
LISTED.forEach((level, rank) => {
  for (const word of words[level].split(' ')) LEVEL_OF.set(word, rank);
});
const BASE_OF = new Map(
  IRREGULAR.split('|').flatMap((group) => {
    const [base, ...forms] = group.trim().split(/\s+/);
    return forms.map((form) => [form, base]);
  }),
);

/** The word itself and what it may be a form of: "stopped" → stop, "tries" → try, "nicer" → nice. */
function basesOf(word) {
  const bases = [word, BASE_OF.get(word)];
  const stem = word.replace(/(?<=..)(?:s|ed|ing|er|est)$/, '');
  if (stem !== word) {
    bases.push(
      stem,
      `${stem}e`,
      stem.replace(/i$/, 'y'),
      stem.replace(/ie$/, 'y'),
      stem.replace(/e$/, ''),
    );
    bases.push(stem.replace(/([bdgklmnprt])\1$/, '$1'));
  }
  return bases;
}

/** 0 (A1) to 3 (B2), undefined when the list has no such word. "walking" is as easy as "walk". */
function rankOf(word) {
  const ranks = basesOf(word).flatMap((base) => LEVEL_OF.get(base) ?? []);
  return ranks.length === 0 ? undefined : Math.min(...ranks);
}

/** "Hue", "bánh", "2015": names, words of the learner's language and numbers have no level. */
const isName = (word, at) =>
  /[^a-z']/i.test(word) || (at > 0 && /^[A-Z]/.test(word) && !/^I\b/.test(word));

/**
 * `hard`: different words that the list puts above the level. `unlisted`: different words it does not have,
 * so rare or too new ("smartphone") and no proof of being hard. `words` counts all but names.
 */
export function checkLevel(text, level) {
  const limit = LISTED.indexOf(level);
  const sentences = text
    .replace(/[’ʼ]/g, "'")
    .split(/(?<=[.!?…]["”)]?)\s+/)
    .map((sentence) => sentence.match(/[\p{L}\p{N}]+(?:'\p{L}+)?/gu) ?? [])
    .filter((found) => found.length > 0);
  const all = sentences.flatMap((sentence) => sentence.filter((word, at) => !isName(word, at)));
  const different = [
    ...new Set(all.map((word) => word.toLowerCase().replace(/(n't|'\p{L}+)$/u, ''))),
  ];
  const total = sentences.reduce((sum, sentence) => sum + sentence.length, 0);
  return {
    words: all.length,
    hard: different.filter((word) => limit >= 0 && rankOf(word) > limit),
    unlisted: different.filter((word) => rankOf(word) === undefined),
    wordsPerSentence: sentences.length === 0 ? 0 : total / sentences.length,
  };
}
