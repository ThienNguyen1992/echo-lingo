import type { TopicDraft } from '@echo-lingo/contracts';

export type ContactDataKind = 'email' | 'phone';

export interface ContactDataMatch {
  kind: ContactDataKind;
  value: string;
}

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

// Phone formats: +country (8-15 digits), local 0-prefix (9-11 digits, excludes dates like 01.02.2024),
// domestic 84-prefix (11 digits), or punctuated 3-3-4 (10 digits, excludes counts and versions).
const PHONE_PATTERNS: readonly RegExp[] = [
  /(?<!\d)\+[1-9](?:[\s().-]*\d){7,14}(?!\d)/g,
  /(?<![\d/])\(?\b0[1-9](?:[\s().-]*\d){7,9}(?![\d/])/g,
  /(?<!\d)84(?:[\s().-]*[1-9])(?:[\s().-]*\d){8}(?!\d)/g,
  /(?<![\d./-])(?:\([1-9]\d{2}\)\s*|[1-9]\d{2}[-.\s])\d{3}[-.\s]\d{4}(?![\d/-]|\.\d)/g,
];

function collectMatches(text: string, pattern: RegExp, kind: ContactDataKind): ContactDataMatch[] {
  const matches: ContactDataMatch[] = [];
  for (const hit of text.matchAll(pattern)) {
    matches.push({ kind, value: hit[0] });
  }
  return matches;
}

/**
 * Scans draft text for e-mail addresses and phone numbers (FR-007), covering international (`+84`),
 * local (`0...`), spaced, dotted, and dashed forms while avoiding false hits on years, dates, and counts.
 */
export function findContactData(text: string): ContactDataMatch[] {
  if (!text) return [];
  const results = collectMatches(text, EMAIL_PATTERN, 'email');
  for (const pattern of PHONE_PATTERNS) {
    results.push(...collectMatches(text, pattern, 'phone'));
  }
  return results;
}

/** What stands in for a removed address or number: no digits or `@`, so it never matches again. */
const REDACTED = '[removed]';

/**
 * The text without its e-mail addresses and phone numbers (feature 014, FR-016): learner sentences
 * are cleaned before a model sees them. Removes exactly what `findContactData` finds.
 */
export function redactContactData(text: string): string {
  return [EMAIL_PATTERN, ...PHONE_PATTERNS].reduce(
    (clean, pattern) => clean.replace(pattern, REDACTED),
    text,
  );
}

type DraftCheckFields = Pick<TopicDraft, 'title' | 'summaryVi' | 'scenario' | 'targetWords'>;

/** True when any learner-facing field of a generated topic draft contains e-mail or phone data. */
export function draftHasContactData(draft: DraftCheckFields): boolean {
  const texts = [
    draft.title,
    draft.summaryVi,
    draft.scenario.partnerRole,
    draft.scenario.learnerRole,
    draft.scenario.setting,
    ...draft.scenario.goals,
    ...draft.targetWords.flatMap((word) => [word.text, ...word.forms]),
  ];
  return texts.some((value) => findContactData(value).length > 0);
}
