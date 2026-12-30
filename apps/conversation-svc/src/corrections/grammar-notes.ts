import type { MistakeCategory } from '@echo-lingo/contracts';

import type { SentenceEdit } from './sentence-edits';

/** Why a correction is right, written by a person: a small model finds mistakes far better than it explains them. */
export interface GrammarNote {
  category: MistakeCategory;
  /** The name of the rule, the same for every mistake of its kind (feature 016 finds earlier ones by it). */
  rule: string;
  /** For the model that chooses: an example of the change. */
  example: string;
  vi: string;
  /** What the change must look like for this reason to be possible, tested on `wrong > right | right sentence`. */
  needs?: RegExp;
}

// A `needs` with `\1` means: the last word is a new one, so not only a word more or less ("am agree" → "agree").
const note = (
  category: MistakeCategory,
  rule: string,
  example: string,
  vi: string,
  needs?: RegExp,
): GrammarNote => ({ category, rule, example, vi, needs });

export const GRAMMAR_NOTES = {
  past_simple: note(
    'tense',
    'past simple for finished actions',
    'Yesterday I go → went; last night she call → called',
    'Việc đã xong trong quá khứ (yesterday, last night, … ago) thì động từ chia ở quá khứ đơn.',
    /^(?![^>]*\b([\w']+)\b[^>]*> [^|]*\b\1 \|)/,
  ),
  past_time_not_perfect: note(
    'tense',
    'no present perfect with a past time',
    'I have seen him yesterday → saw; I have been there last year → went',
    'Câu có mốc thời gian đã qua (yesterday, last summer, in 2015) thì dùng quá khứ đơn, không dùng have/has + V3.',
    /^[^>]*\b(have|has|been|\w+'ve)\b/,
  ),
  perfect_for_since: note(
    'tense',
    'present perfect with for and since',
    'I am living here since 2015 → have lived; I am learning since three years → have been learning for three years',
    'Việc bắt đầu trong quá khứ và vẫn tiếp diễn thì dùng have/has + V3 hoặc have/has been + V-ing. Dùng for với khoảng thời gian, since với mốc bắt đầu.',
    /> [^|]*\b(have|has|for|since)\b/,
  ),
  continuous: note(
    'tense',
    'present continuous for actions now',
    'I reading now → am reading; Look, he runs → is running',
    'Việc đang diễn ra lúc nói thì dùng am/is/are + V-ing.',
    /> [^|]*\b(am|is|are|was|were|be|been)\b [^|]*ing\b/,
  ),
  passive: note(
    'tense',
    'passive with be and past participle',
    'The house built in 1990 → was built',
    'Khi chủ ngữ là người hoặc vật chịu tác động, dùng be + V3.',
    /> [^|]*\b(am|is|are|was|were|be|been)\b/,
  ),
  base_after_do: note(
    'tense',
    'base verb after do, does, did',
    'Did you went → go; he didn’t came → come; she doesn’t likes → like',
    'Sau do/does/did (và don’t, doesn’t, didn’t), động từ giữ nguyên mẫu.',
    /> [^|]*([^s|]|ss) \| .*\b(do|does|did)(n't)?\b/,
  ),
  base_after_modal: note(
    'modal_verb',
    'base verb after a modal',
    'I can to swim → can swim; must to go → must go; will to call → will call',
    'Sau can, could, will, would, must, should là động từ nguyên mẫu, không có to.',
    /\| .*\b(can|could|will|would|must|should|may|might)(n't)?\b|'ll\b/,
  ),
  third_person: note(
    'subject_verb_agreement',
    'third person singular verb',
    'She work → works; he have → has; she don’t → doesn’t',
    'Ở hiện tại đơn, chủ ngữ he, she, it hoặc danh từ số ít đi với động từ thêm -s/-es (have → has, do → does).',
    /> (?!is\b|was\b)[^|]*(s|doesn't) /,
  ),
  plural_verb: note(
    'subject_verb_agreement',
    'plural subject with plural verb',
    'My parents works → work; they has → have; people says → say',
    'Chủ ngữ số nhiều (they, my parents, people) đi với động từ không thêm -s/-es (have, không phải has).',
    /^(?!is\b|was\b)[^>]*(s|doesn't) /,
  ),
  be_form: note(
    'subject_verb_agreement',
    'right form of be',
    'He are → is; we is → are; Tom and Anna is → are; they was → were',
    'I đi với am/was. He, she, it và danh từ số ít đi với is/was. You, we, they và danh từ số nhiều đi với are/were.',
    /^[^>]*\b(am|is|are|was|were|be|been)\b[^>]*> [^|]*\b(am|is|are|was|were|be|been)\b/,
  ),
  there_is_are: note(
    'subject_verb_agreement',
    'there is or there are',
    'There is three books → There are; there are a cat → there is',
    'There is đi với danh từ số ít hoặc không đếm được, there are đi với danh từ số nhiều.',
    /\| .*\bthere (is|are|was|were)\b/,
  ),
  extra_be: note(
    'other',
    'no be before a main verb',
    'I am agree → I agree; I am go to school → I go; she is like → she likes',
    'Câu đã có động từ thường (go, like, agree) thì không thêm am/is/are ngay trước động từ đó.',
    /^[^>]*\b(am|is|are|was|were|be|been)\b[^>]*> (?![^|]*\b(am|is|are|was|were|be|been)\b)/,
  ),
  missing_be: note(
    'other',
    'be before adjectives and nouns',
    'She very kind → She is very kind; they my friends → they are',
    'Trong tiếng Anh, trước tính từ hoặc danh từ chỉ chủ ngữ là gì, thế nào, phải có động từ be (am/is/are/was/were).',
    /^(?![^>]*\b(am|is|are|was|were|be|been)\b)[^>]*> [^|]*\b(am|is|are|was|were|be|been)\b/,
  ),
  plural_noun: note(
    'plural_noun',
    'plural noun for more than one',
    'two cat → two cats; I like apple → apples; many book → many books',
    'Danh từ đếm được dùng ở số nhiều (thường thêm -s/-es) khi có hơn một, hoặc khi nói chung về cả loại.',
    /^(?![^>]*\b([\w']+)\b[^>]*> [^|]*\b\1 \|)(?!(am|is|are|was|were)\b)/,
  ),
  uncountable: note(
    'plural_noun',
    'uncountable nouns',
    'informations → information; many advices → much advice; a big progress → big progress; the news are → is',
    'Information, advice, homework, news, progress, knowledge không đếm được: không thêm -s, và đi với động từ số ít.',
    /\| .*\b(information|advice|homework|news|progress|knowledge|furniture|luggage|equipment|traffic|money)\b/,
  ),
  a_or_an: note(
    'article',
    'a or an by sound',
    'a informative book → an informative book; an university → a university',
    'Dùng an trước âm nguyên âm (an hour, an informative book), dùng a trước âm phụ âm (a book, a university).',
    /\ba\b[^>]*> [^|]*\ban\b|\ban\b[^>]*> [^|]*\ba\b/,
  ),
  missing_article: note(
    'article',
    'article before a singular countable noun',
    'I bought car → a car; she is teacher → a teacher; close door → the door',
    'Danh từ đếm được số ít cần có từ đứng trước: a/an khi mới nhắc lần đầu, the khi người nghe đã biết là cái nào (hoặc my, this…).',
    /^(?![^>]*\b(a|an|the)\b)[^>]*> [^|]*\b(a|an|the)\b/,
  ),
  extra_article: note(
    'article',
    'no article for things in general',
    'I like the music → music; the life is short → life; go to the home → home',
    'Khi nói chung về một thứ (danh từ số nhiều hoặc không đếm được), không dùng a/an/the.',
    /^[^>]*\b(a|an|the)\b[^>]*> (?![^|]*\b(a|an|the)\b)/,
  ),
  ing_after_verb: note(
    'other',
    'verb plus ing form',
    'enjoy to watch → enjoy watching; stopped to smoke → stopped smoking; denied to take → denied taking',
    'Sau enjoy, avoid, finish, deny, practise, và stop khi nghĩa là “bỏ hẳn”, động từ ở dạng V-ing.',
    /^(?![^>]*\b([\w']+)\b[^>]*> [^|]*\b\1 \|)[^>]*> [^|]*ing\b/,
  ),
  to_after_verb: note(
    'other',
    'verb plus to infinitive',
    'I want go → want to go; she decided buying → decided to buy',
    'Sau want, need, hope, plan, decide, agree, dùng to + động từ nguyên mẫu.',
    /> [^|]*\bto\b(?! (me|you|him|her|us|them|it)\b)/,
  ),
  ing_after_preposition: note(
    'preposition',
    'ing form after a preposition',
    'look forward to meet → meeting; used to wake (habit) → waking; insisted to pay → insisted on paying; good at cook → cooking',
    'Sau giới từ, động từ ở dạng V-ing. Trong look forward to và be used to (đã quen), to cũng là giới từ.',
    /^(?![^>]*\b([\w']+)\b[^>]*> [^|]*\b\1 \|)[^>]*> [^|]*ing\b/,
  ),
  to_for_purpose: note(
    'other',
    'to infinitive for purpose',
    'I went there for buying food → to buy food; for to learn → to learn',
    'Nói mục đích của hành động (“để làm gì”) thì dùng to + động từ nguyên mẫu.',
    /> to (?!(me|you|him|her|us|them|it)\b)\w/,
  ),
  right_preposition: note(
    'preposition',
    'preposition that goes with the word',
    'good in math → good at; married with → married to; depend of → depend on; in Monday → on Monday',
    'Mỗi từ đi với một giới từ riêng, nên học cả cụm: good at, married to, interested in, depend on, on Monday.',
    /> [^|]*\b(in|on|at|to|of|for|with|about|by|from|into|after)\b/,
  ),
  no_preposition: note(
    'preposition',
    'verbs without a preposition',
    'discuss about the plan → discuss the plan; despite of → despite; go to home → go home',
    'Một số từ đi thẳng với phần sau, không cần giới từ như tiếng Việt: discuss something, enter a room, despite something, go home.',
    /^[^>]*\b(in|on|at|to|of|for|with|about|by|from|into|after)\b/,
  ),
  comparison: note(
    'comparison',
    'comparative and superlative forms',
    'more taller → taller; most tall → tallest; more expensive then → than; beautifuler → more beautiful',
    'So sánh: tính từ ngắn thêm -er/-est, tính từ dài dùng more/most, không dùng cả hai cùng lúc. “Hơn” là than, không phải then.',
    /^[^|]*\b(\w+er|\w+est|more|most|less|least|than|worse|worst)\b/,
  ),
  ed_or_ing: note(
    'word_choice',
    'ed or ing adjectives',
    'I am boring in class → bored; I am interesting in music → interested; the film was bored → boring',
    'Tính từ đuôi -ed nói cảm giác của người (bored, interested). Tính từ đuôi -ing nói thứ gây ra cảm giác đó (boring, interesting).',
    /^(?![^>]*\b([\w']+)\b[^>]*> [^|]*\b\1 \|)[^>]*(ed|ing)\b[^>]*> [^|]*(ed|ing)\b/,
  ),
  adjective_or_adverb: note(
    'word_choice',
    'adjective or adverb',
    'She is beautifully → beautiful; he sings good → well; drive careful → carefully',
    'Sau be, look, feel dùng tính từ. Bổ nghĩa cho hành động thì dùng trạng từ (thường có đuôi -ly; good → well).',
    /^[^|]*(ly|\bwell|\bgood|\bhard|\bfast)\b/,
  ),
  very_with_verb: note(
    'word_order',
    'very does not go before a verb',
    'I very like it → I really like it; I very want → I really want',
    'Very không đứng trước động từ. Nói really like, hoặc like … very much.',
    /^[^>]*\bvery\b/,
  ),
  if_unreal_now: note(
    'tense',
    'second conditional',
    'If I am you, I would → If I were you; if I have money, I would → had',
    'Điều không có thật ở hiện tại: sau if dùng quá khứ đơn (be thường là were), vế kia dùng would + động từ nguyên mẫu.',
    /\| .*\bif\b.*\b(would|could|might)\b|\| .*\b(would|could|might)\b.*\bif\b/,
  ),
  if_future: note(
    'tense',
    'present simple after if and when',
    'If I will have time, I will → If I have time; when he will come → when he comes',
    'Nói về tương lai, sau if và when dùng hiện tại đơn; will chỉ ở vế chính.',
    /\| .*\b(if|when|until|before|after|as soon as)\b/,
  ),
  if_unreal_past: note(
    'tense',
    'third conditional',
    'If I would have known → If I had known; if she came earlier (in the past) → had come',
    'Điều không có thật trong quá khứ: sau if dùng had + V3, vế kia dùng would have + V3.',
    /\| .*\b(if|had)\b.*\bhave\b/,
  ),
  wish: note(
    'tense',
    'past form after wish',
    'I wish I can → could; I wish I have → had; I wish I know → knew',
    'Sau wish, điều ước về hiện tại dùng dạng quá khứ: I wish I could, I wish I had, I wish I knew.',
    /\| .*\bwish/,
  ),
  question_inside: note(
    'question_form',
    'word order in indirect questions',
    'He asked where was the station → where the station was; do you know where does she live → where she lives',
    'Câu hỏi nằm trong một câu khác thì xếp như câu kể: chủ ngữ đứng trước động từ, không thêm do/does/did.',
    /\| .*\w+ .*\b(what|where|when|why|who|how|which|if|whether)\b/,
  ),
  question_order: note(
    'question_form',
    'word order in questions',
    'What you do? → What do you do?; where you are going → where are you going; you like it? → do you like it?',
    'Câu hỏi cần do/does/did trước chủ ngữ, hoặc đưa be, can, will lên trước chủ ngữ.',
    /> [^|]*\b(do|does|did|am|is|are|was|were|can|could|will|would|have|has)\b.*\?$/,
  ),
  inversion: note(
    'word_order',
    'inversion after negative words',
    'Hardly I had arrived → Hardly had I arrived; not only he is → not only is he; never I saw → never did I see',
    'Hardly, never, not only đứng đầu câu thì đưa trợ động từ hoặc be lên trước chủ ngữ.',
    /\| .*\b(hardly|never|not only|rarely|seldom|no sooner|only)\b/,
  ),
  one_linking_word: note(
    'conjunction',
    'one linking word is enough',
    'Although it rained, but we → although it rained, we; because I was ill, so I → because I was ill, I',
    'Đã có although thì không thêm but, đã có because thì không thêm so ở vế sau.',
    /^[^>]*\b(but|so|although|though|because)\b/,
  ),
  say_tell_explain: note(
    'word_choice',
    'say, tell and explain',
    'She said me → told me; he explained me the rule → explained the rule to me; tell to me → tell me',
    'Tell đi thẳng với người nghe (tell me). Say và explain thì không: say something to me, explain something to me.',
    /\| .*\b(say|says|said|tell|tells|told|explain\w*)\b/,
  ),
  suggest: note(
    'other',
    'suggest plus ing or that clause',
    'She suggested me to take a taxi → suggested that I take; suggest to go → suggest going',
    'Suggest không đi với “ai đó + to”. Dùng suggest + V-ing, hoặc suggest (that) + chủ ngữ + động từ nguyên mẫu.',
    /\| .*\bsuggest/,
  ),
  one_negative: note(
    'other',
    'one negative in a sentence',
    'I didn’t see nobody → anyone; I don’t know nothing → anything',
    'Câu đã có not thì dùng anyone, anything, anywhere. Hai từ phủ định trong một câu là sai.',
    /^[^>]*\b(no|nobody|nothing|nowhere|never|none)\b/,
  ),
  pronoun: note(
    'pronoun',
    'right form of the pronoun',
    'Me and him went → He and I; she gave it to I → me; he brother → his brother',
    'Đại từ đổi theo vai trò: chủ ngữ I, he, she, we, they; tân ngữ me, him, her, us, them; sở hữu my, his, her, our, their.',
    /^[^|]*\b(i|me|my|he|him|his|she|her|we|us|our|they|them|their|its?)\b/,
  ),
  lend_borrow: note(
    'word_choice',
    'borrow or lend',
    'Can you borrow me your pen → lend me',
    'Borrow là mượn của người khác, lend là cho người khác mượn: Can you lend me…? / Can I borrow…?',
    /^[^|]*\b(lend|borrow)/,
  ),
  natural_phrase: note(
    'collocation',
    'words that go together',
    'open the light → turn on the light; make homework → do homework; do a mistake → make a mistake; as a part-time → part-time',
    'Các từ này đi với nhau thành cụm cố định. Dịch từng từ từ tiếng Việt dễ bị sai, nên học cả cụm.',
  ),
  word_order: note(
    'word_order',
    'adjectives, adverbs and objects in order',
    'a car red → a red car; I like very much it → I like it very much; always I go → I always go',
    'Trật tự từ khác tiếng Việt: tính từ đứng trước danh từ, và tân ngữ đứng ngay sau động từ.',
  ),
} as const satisfies Record<string, GrammarNote>;

/** Says only what was changed, which is always true: for a correction that no note is about. */
export const OTHER_NOTE: GrammarNote = {
  category: 'other',
  rule: 'natural English wording',
  example: '',
  vi: '',
};

/** Found by code: the model gave a grammar rule for half of the spelling mistakes (docs/metrics.md). */
export const SPELLING_NOTE: GrammarNote = {
  category: 'other',
  rule: 'spelling',
  example: '',
  vi: 'Từ này viết sai chính tả.',
};

/** Mistakes only the question before shows ("What did you do?" – "I go home."): found by code, so named by code. */
export const ANSWER_TIME_NOTE: GrammarNote = {
  category: 'tense',
  rule: 'answer in the time of the question',
  example: '',
  vi: 'Câu hỏi nói về thời gian nào thì động từ trong câu trả lời chia theo thời gian đó.',
};
export const ANSWER_PERSON_NOTE: GrammarNote = {
  category: 'pronoun',
  rule: 'he, she, it or they as in the question',
  example: '',
  vi: 'Đại từ phải đúng với người hoặc vật được hỏi: he cho nam, she cho nữ, it cho vật, they cho số nhiều.',
};

/** The notes that can be about this change. The model chooses among them only: it likes to pick a rule at random. */
export function possibleNotes({ wrong, right }: SentenceEdit): string[] {
  const change = `${wrong.words} > ${right.words} | ${right.sentence}`
    .toLowerCase()
    .replaceAll('’', "'");
  return Object.entries<GrammarNote>(GRAMMAR_NOTES)
    .filter(([, { needs }]) => !needs || needs.test(change))
    .map(([id]) => id);
}
