/**
 * Scripted answers of the fake structured model for `correction_analysis` (feature 012): a small
 * table of known learner messages, so tests, CI and local runs without a key get the same cards
 * every time. A message that is not in the table has no mistakes.
 */
interface FakeMistake {
  wrong: string;
  corrected: string;
  natural: string;
  explanationVi: string;
  kind: 'grammar' | 'wording';
  category: string;
  rule: string;
  changesMeaning: boolean;
}

const PAST_SIMPLE = 'Dùng quá khứ đơn khi nói về việc đã xảy ra.';

const TABLE: Record<string, FakeMistake[]> = {
  // The example of the spec (US1): one mistake that changes the meaning.
  'yesterday i go to the supermarket.': [
    {
      wrong: 'I go',
      corrected: 'Yesterday I went to the supermarket.',
      natural: 'I went grocery shopping yesterday.',
      explanationVi: PAST_SIMPLE,
      kind: 'grammar',
      category: 'tense',
      rule: 'past simple for finished actions',
      changesMeaning: true,
    },
  ],
  // A small slip that does not change the meaning.
  "she don't like coffee.": [
    {
      wrong: "don't",
      corrected: "She doesn't like coffee.",
      natural: "She isn't a coffee drinker.",
      explanationVi: 'Với she/he/it dùng doesn’t, không dùng don’t.',
      kind: 'grammar',
      category: 'subject_verb_agreement',
      rule: 'he, she, it takes -s',
      changesMeaning: false,
    },
  ],
  'i am very interesting in music.': [
    {
      wrong: 'interesting',
      corrected: 'I am very interested in music.',
      natural: "I'm really into music.",
      explanationVi: 'Dùng interested để nói mình thấy hứng thú.',
      kind: 'wording',
      category: 'word_choice',
      rule: '-ed or -ing adjective',
      changesMeaning: false,
    },
  ],
  // Two mistakes, in the order of the sentence.
  'yesterday i go to the shop and buy a apple.': [
    {
      wrong: 'I go',
      corrected: 'Yesterday I went to the shop and buy a apple.',
      natural: 'I went to the shop yesterday.',
      explanationVi: PAST_SIMPLE,
      kind: 'grammar',
      category: 'tense',
      rule: 'past simple for finished actions',
      changesMeaning: true,
    },
    {
      wrong: 'a apple',
      corrected: 'Yesterday I go to the shop and buy an apple.',
      natural: 'I bought an apple.',
      explanationVi: 'Dùng an trước từ bắt đầu bằng nguyên âm.',
      kind: 'grammar',
      category: 'article',
      rule: 'an before a vowel sound',
      changesMeaning: false,
    },
  ],
  // Four mistakes, to try the limit of three cards of Accuracy First.
  'yesterday i go to school and i see he friend with a apple.': [
    {
      wrong: 'I go',
      corrected: 'Yesterday I went to school and i see he friend with a apple.',
      natural: 'I went to school yesterday.',
      explanationVi: PAST_SIMPLE,
      kind: 'grammar',
      category: 'tense',
      rule: 'past simple for finished actions',
      changesMeaning: true,
    },
    {
      wrong: 'i see',
      corrected: 'Yesterday I go to school and I saw he friend with a apple.',
      natural: 'I saw his friend there.',
      explanationVi: 'Việc đã xảy ra dùng quá khứ đơn: saw.',
      kind: 'grammar',
      category: 'tense',
      rule: 'past simple for finished actions',
      changesMeaning: true,
    },
    {
      wrong: 'he friend',
      corrected: 'Yesterday I go to school and i see his friend with a apple.',
      natural: 'I saw his friend.',
      explanationVi: 'Trước danh từ dùng his (của anh ấy), không dùng he.',
      kind: 'grammar',
      category: 'pronoun',
      rule: 'possessive before a noun',
      changesMeaning: false,
    },
    {
      wrong: 'a apple',
      corrected: 'Yesterday I go to school and i see he friend with an apple.',
      natural: 'I saw him with an apple.',
      explanationVi: 'Dùng an trước từ bắt đầu bằng nguyên âm.',
      kind: 'grammar',
      category: 'article',
      rule: 'an before a vowel sound',
      changesMeaning: false,
    },
  ],
};

/** The message between the triple quotes of the analysis input. */
export function messageOfAnalysisInput(input: string): string {
  return /"""\n([\s\S]*?)\n"""/.exec(input)?.[1]?.trim() ?? '';
}

/** Put this in the learner message to get an answer of the wrong shape. */
const INVALID_SHAPE = 'trigger:invalid_shape';

/** `{ mistakes }` for the learner message in `input` (a wrong shape on `trigger:invalid_shape`). */
export function fakeAnalysis(input: string): { mistakes: FakeMistake[] | string } {
  const message = messageOfAnalysisInput(input).toLowerCase();
  if (message.includes(INVALID_SHAPE)) return { mistakes: 'not a list' };
  return { mistakes: structuredClone(TABLE[message] ?? []) };
}
