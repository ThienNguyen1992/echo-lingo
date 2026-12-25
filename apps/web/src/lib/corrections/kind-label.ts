import type { MistakeKind } from '@echo-lingo/contracts';

/** T044 (feature 012): the Vietnamese name of a kind of mistake, for the History list. */
export const KIND_LABEL: Record<MistakeKind, string> = {
  grammar: 'Ngữ pháp',
  wording: 'Cách dùng từ',
  pronunciation: 'Phát âm',
};

/** The label of `kind`; a kind this app does not know yet is shown as "Lỗi" rather than hidden. */
export function kindLabel(kind: string): string {
  return (KIND_LABEL as Record<string, string>)[kind] ?? 'Lỗi';
}
