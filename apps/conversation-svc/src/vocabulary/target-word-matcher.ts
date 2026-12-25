import type { TargetWord } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

const CURLY_APOSTROPHES = /[\u2018\u2019\u02bc]/g;
const NON_WORD = /[^\p{L}\p{N}']+/gu;
const CVC_ENDING = /(?:qu|[^aeiou])[aeiou][bcdfghjklmnpqrstvz]$/;

/** Normalizes text into clean lowercase word tokens, stripping possessives and surrounding quotes. */
function tokenize(text: string): string[] {
  const normalized = text.normalize('NFKC').toLowerCase().replace(CURLY_APOSTROPHES, "'");
  return normalized
    .replace(NON_WORD, ' ')
    .trim()
    .split(/\s+/)
    .map((token) =>
      token
        .replace(/^'+|'+$/g, '')
        .replace(/'s$/u, '')
        .replace(/'+$/u, ''),
    )
    .filter((token) => token.length > 0);
}

/** Plural and third-person singular regular forms of a base English word. */
function addPluralForms(word: string, forms: Set<string>): void {
  forms.add(`${word}s`);
  if (/(?:s|sh|ch|x|z|o)$/.test(word)) forms.add(`${word}es`);
  if (/[^aeiou]y$/.test(word)) forms.add(`${word.slice(0, -1)}ies`);
}

/** Past (-ed/-d) and progressive (-ing) regular forms, including CVC doubling and final-e drop. */
function addVerbForms(word: string, forms: Set<string>): void {
  if (word.endsWith('e')) {
    forms.add(`${word}d`);
    if (word.endsWith('ie')) forms.add(`${word.slice(0, -2)}ying`);
    else if (!/(?:ee|ye|oe)$/.test(word)) forms.add(`${word.slice(0, -1)}ing`);
    else forms.add(`${word}ing`);
    return;
  }
  if (/[^aeiou]y$/.test(word)) {
    forms.add(`${word.slice(0, -1)}ied`);
    forms.add(`${word}ing`);
    return;
  }
  forms.add(`${word}ed`);
  forms.add(`${word}ing`);
  if (word.length >= 3 && CVC_ENDING.test(word)) {
    const last = word.at(-1);
    forms.add(`${word}${last}ed`);
    forms.add(`${word}${last}ing`);
  }
}

/** All regular accepted forms of one base word token (research R9). */
function regularFormsOf(word: string): Set<string> {
  const forms = new Set<string>([word]);
  if (word.length === 0) return forms;
  addPluralForms(word, forms);
  addVerbForms(word, forms);
  return forms;
}

/** True when `phraseTokens` appear consecutively in `learnerTokens`, each in an accepted regular form. */
function matchesSequence(
  learnerTokens: readonly string[],
  phraseTokens: readonly string[],
): boolean {
  if (phraseTokens.length === 0 || phraseTokens.length > learnerTokens.length) return false;
  const accepted = phraseTokens.map(regularFormsOf);
  const limit = learnerTokens.length - phraseTokens.length;
  for (let start = 0; start <= limit; start++) {
    let allMatch = true;
    for (let offset = 0; offset < accepted.length; offset++) {
      if (!accepted[offset]?.has(learnerTokens[start + offset] ?? '')) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return true;
  }
  return false;
}

/**
 * Pure rule-based matcher for target vocabulary (research R9, FR-012, SC-004).
 * Matches whole tokens only (never substrings), regular inflections, listed irregular forms,
 * and consecutive multi-word phrases.
 */
@Injectable()
export class TargetWordMatcher {
  match(learnerText: string, targetWords: readonly TargetWord[]): string[] {
    const learnerTokens = tokenize(learnerText);
    if (learnerTokens.length === 0) return [];
    const learnerSet = new Set(learnerTokens);
    const matched: string[] = [];

    for (const target of targetWords) {
      if (this.matchesTarget(learnerTokens, learnerSet, target)) {
        matched.push(target.text);
      }
    }
    return matched;
  }

  private matchesTarget(
    learnerTokens: readonly string[],
    learnerSet: ReadonlySet<string>,
    target: TargetWord,
  ): boolean {
    const baseTokens = tokenize(target.text);
    if (baseTokens.length === 1) {
      const regular = regularFormsOf(baseTokens[0] ?? '');
      for (const form of regular) {
        if (learnerSet.has(form)) return true;
      }
    } else if (matchesSequence(learnerTokens, baseTokens)) {
      return true;
    }

    return target.forms.some((form) => {
      const formTokens = tokenize(form);
      return formTokens.length === 1
        ? learnerSet.has(formTokens[0] ?? '')
        : matchesSequence(learnerTokens, formTokens);
    });
  }
}
