// T007 (feature 016, FR-025, SC-001, SC-002): the pure parts of the search measurement.
// `eval-memory.mjs` fetches the vectors; this file ranks, chooses the threshold and counts.

const STOP_WORDS = new Set(
  (
    'a an the i you he she it we they me him her us them my your his its our their is am are was were be been ' +
    'do does did have has had to of in on at for with and or but so that this these those not no what who how ' +
    'can could will would must very too s t ' +
    'là và của có không thì mà nên khi vì với cho từ một phải dùng nói đi đã đang về ở này đó các những'
  ).split(' '),
);

/** Lower-case words without the common ones; English endings are cut so "cats" finds "cat". */
export function mainWords(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => !STOP_WORDS.has(word))
    .map((word) => (/^[a-z]{5,}$/.test(word) ? word.replace(/(ing|ed|es|s)$/, '') : word))
    .map((word) => (/^[a-z]{4}$/.test(word) ? word.replace(/s$/, '') : word));
}

export const sharesMainWord = (a, b) => {
  const words = new Set(mainWords(a));
  return mainWords(b).some((word) => words.has(word));
};

const best = (scored) => scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);

/** Plain keyword search (BM25, k1 1.2, b 0.75): only items that share a word are returned. */
export function rankByWords(items, question) {
  const docs = items.map((item) => mainWords(item.text));
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length;
  const words = [...new Set(mainWords(question))];
  const idf = new Map(
    words.map((word) => {
      const found = docs.filter((doc) => doc.includes(word)).length;
      return [word, Math.log(1 + (docs.length - found + 0.5) / (found + 0.5))];
    }),
  );
  return best(
    items.map((item, i) => {
      const doc = docs[i];
      const score = words.reduce((sum, word) => {
        const count = doc.filter((other) => other === word).length;
        const norm = 1.2 * (0.25 + (0.75 * doc.length) / average);
        return sum + (idf.get(word) * count * 2.2) / (count + norm);
      }, 0);
      return { id: item.id, score };
    }),
  );
}

/** The vectors have length 1, so the dot product is the cosine similarity. */
export function rankByMeaning(items, vectors, questionVector) {
  return best(
    items.map((item, i) => ({
      id: item.id,
      score: vectors[i].reduce((sum, value, k) => sum + value * questionVector[k], 0),
    })),
  );
}

/**
 * `ranked[i]` answers `questions[i]`. `top3` / `top1`: share of the questions with a right answer that
 * find it among the first 3 / first; `empty`: share of the others that return nothing.
 */
export function score(questions, ranked, threshold = 0) {
  const count = { answerable: 0, top3: 0, top1: 0, none: 0, empty: 0 };
  const misses = [];
  questions.forEach(({ right }, i) => {
    const found = ranked[i].filter((item) => item.score >= threshold).slice(0, 3);
    if (right === null) {
      count.none += 1;
      if (found.length === 0) count.empty += 1;
      else misses.push(i);
      return;
    }
    count.answerable += 1;
    if (found[0]?.id === right) count.top1 += 1;
    if (found.some((item) => item.id === right)) count.top3 += 1;
    else misses.push(i);
  });
  return {
    top3: count.top3 / count.answerable,
    top1: count.top1 / count.answerable,
    empty: count.none === 0 ? null : count.empty / count.none,
    misses,
  };
}

/** The threshold with the best sum of `top3` and `empty`; the middle of the best range. */
export function chooseThreshold(questions, ranked) {
  const steps = Array.from({ length: 100 }, (_, i) => i / 100);
  const sums = steps.map((step) => {
    const result = score(questions, ranked, step);
    return result.top3 + result.empty;
  });
  const top = Math.max(...sums);
  const winners = steps.filter((_, i) => sums[i] > top - 1e-9);
  return winners[Math.floor(winners.length / 2)];
}

/** The three texts for a mistake compared in research R6. */
export const MISTAKE_TEXTS = {
  explanation: (m) => m.explanationVi,
  'category + explanation': (m) => `${m.category.replaceAll('_', ' ')}: ${m.explanationVi}`,
  'explanation + sentence': (m) => `${m.explanationVi} ${m.wrong} → ${m.corrected}`,
};
