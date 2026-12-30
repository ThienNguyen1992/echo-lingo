// Reads the learner sentences of the BEA-2019 shared task (M2 format) and says if a correction card agrees with
// the annotator. No model here, so it is tested without one.

/** Mistakes nobody hears: they are repaired first, as speech recognition writes them right. */
const NOT_SPOKEN = /SPELL|ORTH|PUNCT/;
const [MIN_WORDS, MAX_WORDS] = [5, 25];

/** `do n't` → `don't`, `home .` → `home.` */
export const detokenise = (tokens) =>
  tokens
    .filter(Boolean)
    .join(' ')
    .replace(/ (n't|'(?:s|m|re|ve|ll|d)\b|[.,!?;:%)])/gi, '$1')
    .replace(/\( /g, '(');

/** The tokens with these edits made; from the end, so earlier positions stay right. */
function apply(tokens, edits) {
  const result = [...tokens];
  for (const { from, to, words } of [...edits].reverse()) result.splice(from, to - from, ...words);
  return detokenise(result);
}

/**
 * One block of an M2 file (`single`: each correction alone, `accepted`: neighbours together too), or null when
 * it is no use as something a learner says.
 */
export function readBlock(block) {
  const [first, ...lines] = block.trim().split('\n');
  const tokens = first.replace(/^S /, '').split(' ');
  const edits = lines
    .map((line) => line.replace(/^A /, '').split('|||'))
    .filter(([, type]) => type !== 'noop')
    .map(([span, type, words]) => {
      const [from, to] = span.split(' ').map(Number);
      return { from, to, type, words: words.split(' ').filter(Boolean) };
    });
  // UNK: the annotator saw a mistake and did not say what is right.
  if (edits.some(({ type }) => type === 'UNK')) return null;
  const silent = edits.filter(({ type }) => NOT_SPOKEN.test(type));
  const spoken = edits.filter(({ type }) => !NOT_SPOKEN.test(type));
  const sentence = apply(tokens, silent);
  const words = sentence.split(' ').length;
  if (words < MIN_WORDS || words > MAX_WORDS || /["“”@]|\d{4,}/.test(sentence)) return null;
  const withEdits = (chosen) =>
    apply(
      tokens,
      edits.filter((e) => silent.includes(e) || chosen.includes(e)),
    );
  // The app may show neighbouring mistakes on one card, so every run of them is an accepted answer.
  const accepted = spoken.flatMap((_, i) =>
    spoken.slice(i).map((_, length) => withEdits(spoken.slice(i, i + length + 1))),
  );
  return { sentence, accepted, single: spoken.map((edit) => withEdits([edit])) };
}

/**
 * `count` blocks spread evenly over the usable ones that pass `keep`: the same ones on every run. `shift` (0 to
 * under 1) takes the ones between them, for a test on sentences that nothing was tuned on.
 */
export function pick(blocks, count, keep, shift = 0) {
  const usable = blocks.map(readBlock).filter((block) => block && keep(block));
  const step = usable.length / count;
  return step <= 1
    ? usable
    : Array.from({ length: count }, (_, i) => usable[Math.floor((i + shift) * step)]);
}

/**
 * How one card compares with the annotator: `same` words, `place` (a mistake is there, other words) or `other`
 * (the annotator changed nothing there). `changed(sentence, corrected)` gives the changed word ranges.
 */
export function judge(item, corrected, changed, normalise) {
  if (item.accepted.some((answer) => normalise(answer) === normalise(corrected))) return 'same';
  const mine = changed(item.sentence, corrected);
  const theirs = item.single.flatMap((answer) => changed(item.sentence, answer));
  return mine.some((a) => theirs.some((b) => a.from < b.to && b.from < a.to)) ? 'place' : 'other';
}

/** True when the words of a doubt are, or stand next to, words the annotator changed. */
export function doubtFits(item, words, changed, normalise) {
  const [all, some] = [item.sentence, words].map((text) => text.split(/\s+/).map(normalise));
  const theirs = item.single.flatMap((answer) => changed(item.sentence, answer));
  return all.some(
    (_, at) =>
      some.every((word, i) => all[at + i] === word) &&
      theirs.some(({ from, to }) => at < to && from < at + some.length),
  );
}
