import type { Correction, CorrectionsEvent, Message } from '@echo-lingo/contracts';

/**
 * T033 (feature 012): the state of correction cards on the conversation screen. The cards live on
 * the learner message they belong to (`Message.corrections`), so the same shape comes from the
 * `reply:corrections` event while talking and from the stored session after a reload.
 */

/** The learner message `event.messageId` now carries `event.cards`; each card shows once. */
export function applyCorrections(messages: Message[], event: CorrectionsEvent): Message[] {
  return messages.map((message) =>
    message.id === event.messageId
      ? { ...message, corrections: mergeCards(message.corrections ?? [], event.cards) }
      : message,
  );
}

/** `existing` cards plus the `added` ones that are not there yet (by id), in the order shown. */
export function mergeCards(
  existing: readonly Correction[],
  added: readonly Correction[],
): Correction[] {
  const known = new Set(existing.map((card) => card.id));
  return [...existing, ...added.filter((card) => !known.has(card.id))];
}

/** One line of a card: its label (Vietnamese), the text, and the language the text is in. */
export interface CardLine {
  key: 'said' | 'corrected' | 'natural' | 'why';
  label: string;
  text: string;
  lang: 'en' | 'vi';
}

/** The lines of a card, in order (FR-010): four, or three for a word that was not said clearly. */
export function cardLines(card: Correction): CardLine[] {
  if (card.kind === 'pronunciation') {
    return [
      { key: 'said', label: 'Bạn nói', text: card.said, lang: 'en' },
      { key: 'corrected', label: 'Từ cần luyện', text: card.corrected, lang: 'en' },
      { key: 'why', label: 'Vì sao', text: card.explanationVi, lang: 'vi' },
    ];
  }
  return [
    { key: 'said', label: 'Bạn nói', text: card.said, lang: 'en' },
    { key: 'corrected', label: 'Đúng là', text: card.corrected, lang: 'en' },
    { key: 'natural', label: 'Tự nhiên hơn', text: card.natural, lang: 'en' },
    { key: 'why', label: 'Vì sao', text: card.explanationVi, lang: 'vi' },
  ];
}

/**
 * `said` cut around the wrong fragment so it can be highlighted: `[before, wrong, after]`. When
 * the fragment is not found (it should always be) the whole sentence is `before`.
 */
export function highlightWrong(said: string, wrong: string): [string, string, string] {
  const at = said.toLowerCase().indexOf(wrong.toLowerCase());
  if (at < 0 || wrong.length === 0) return [said, '', ''];
  return [said.slice(0, at), said.slice(at, at + wrong.length), said.slice(at + wrong.length)];
}

/** `hidden` with the count of `event`'s message set (a count of 0 removes it). */
export function withHidden(
  hidden: Readonly<Record<string, number>>,
  event: CorrectionsEvent,
): Readonly<Record<string, number>> {
  const rest = Object.fromEntries(Object.entries(hidden).filter(([id]) => id !== event.messageId));
  return event.hiddenCount > 0 ? { ...rest, [event.messageId]: event.hiddenCount } : rest;
}

/** `doubts` with the uncertain places of `event`'s message, if it has any. */
export function withDoubts(
  doubts: Readonly<Record<string, readonly string[]>>,
  event: CorrectionsEvent,
): Readonly<Record<string, readonly string[]>> {
  return event.doubts.length > 0 ? { ...doubts, [event.messageId]: event.doubts } : doubts;
}

/** The line under the cards when mistakes were saved without one (FR-014); null when none. */
export function hiddenLine(count: number): string | null {
  return count > 0 ? `Còn ${count} lỗi đã lưu` : null;
}
