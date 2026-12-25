import type { PracticeCategory, PracticeSentence } from './api.ts';

/** What a query looks like to the page; only the parts the decision needs. */
export interface QueryLike<T> {
  data?: T;
  isError: boolean;
  isSuccess: boolean;
  /** The HTTP status of the failure when it came from the gateway. */
  errorStatus?: number;
}

export type LoadState =
  | { kind: 'missing' }
  | { kind: 'failed' }
  | { kind: 'empty' }
  | { kind: 'loading' }
  | { kind: 'ready'; category: PracticeCategory; sentence: PracticeSentence };

function readyOrWaiting(
  category: PracticeCategory | undefined,
  sentences: QueryLike<PracticeSentence[]>,
  index: number,
): LoadState {
  if (!category) return { kind: 'loading' };
  const sentence = sentences.data?.[index] ?? sentences.data?.[0];
  if (sentence) return { kind: 'ready', category, sentence };
  return sentences.isSuccess ? { kind: 'empty' } : { kind: 'loading' };
}

/**
 * What the practice page shows for a sound group: a notice when the group does not exist, a notice
 * when loading failed, a note when the group has no sentences yet, a waiting line, or the chosen
 * sentence (the first by default; T034, T067).
 */
export function loadState(
  categoryId: string,
  categories: QueryLike<PracticeCategory[]>,
  sentences: QueryLike<PracticeSentence[]>,
  index = 0,
): LoadState {
  const category = categories.data?.find((c) => c.id === categoryId);
  const unknownGroup = sentences.errorStatus === 404 || (categories.isSuccess && !category);
  if (unknownGroup) return { kind: 'missing' };
  if (categories.isError || sentences.isError) return { kind: 'failed' };
  return readyOrWaiting(category, sentences, index);
}
