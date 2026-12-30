import { GRAMMAR_NOTES, possibleNotes } from '../src/corrections/grammar-notes';
import { sentenceEdits } from '../src/corrections/sentence-edits';

const edits = (message: string, rewritten: string) =>
  sentenceEdits(message, rewritten).map(({ wrong, corrected }) => [wrong.words, corrected]);

describe('sentenceEdits', () => {
  it('gives each changed place its own correction of the message', () => {
    expect(
      edits(
        'Yesterday I go to the cinema and she buy a ticket.',
        'Yesterday I went to the cinema and she bought a ticket.',
      ),
    ).toEqual([
      ['go', 'Yesterday I went to the cinema and she buy a ticket.'],
      ['buy', 'Yesterday I go to the cinema and she bought a ticket.'],
    ]);
  });

  it('compares the rewritten message with itself without the change, so other mistakes do not count', () => {
    const [first] = sentenceEdits(
      'I go there and she buy a car.',
      'I went there and she bought a car.',
    );
    expect(first?.wrong).toEqual({ words: 'go', sentence: 'I go there and she bought a car.' });
    expect(first?.right).toEqual({ words: 'went', sentence: 'I went there and she bought a car.' });
  });

  it('keeps changes together that are at most two words apart', () => {
    expect(
      edits(
        'I am learning English since three years.',
        'I have been learning English for three years.',
      ),
    ).toEqual([['am learning English since', 'I have been learning English for three years.']]);
    expect(edits('Do you know where does she live?', 'Do you know where she lives?')).toEqual([
      ['does she live', 'Do you know where she lives?'],
    ]);
  });

  it('shows a neighbour with a word that is missing or too much', () => {
    expect(edits('I bought new car.', 'I bought a new car.')).toEqual([
      ['new', 'I bought a new car.'],
    ]);
    expect(edits('She made a big progress.', 'She made big progress.')).toEqual([
      ['a big', 'She made big progress.'],
    ]);
    expect(edits('I am waiting', 'I am waiting outside.')).toEqual([
      ['waiting', 'I am waiting outside'],
    ]);
    expect(edits('I am becoming it.', 'I am becoming.')).toEqual([
      ['becoming it', 'I am becoming.'],
    ]);
  });

  it('keeps a moved word in one correction', () => {
    expect(
      edits('He asked me where was the station.', 'He asked me where the station was.'),
    ).toEqual([['was the station', 'He asked me where the station was.']]);
    expect(edits('I very like this song.', 'I like this song very much.')).toEqual([
      ['very like this song', 'I like this song very much.'],
    ]);
  });

  it('ignores punctuation, spaces inside a name and words in Vietnamese', () => {
    expect(edits('i went to Da Lat last summer', 'I went to Dalat, last summer.')).toEqual([]);
    expect(edits('We ate phở there.', 'We ate noodles there.')).toEqual([]);
    expect(edits('I like tea.', 'I like tea.')).toEqual([]);
  });
});

describe('possibleNotes', () => {
  it.each([
    ['He is more expensive then me.', 'He is more expensive than me.', 'comparison', 'ed_or_ing'],
    ['I stopped to smoke.', 'I stopped smoking.', 'ing_after_verb', 'to_for_purpose'],
    [
      'Do you know where does she live?',
      'Do you know where she lives?',
      'question_inside',
      'base_after_do',
    ],
    [
      'Do you know where does he go?',
      'Do you know where he goes?',
      'question_inside',
      'question_order',
    ],
    ['The homework were hard.', 'The homework was hard.', 'be_form', 'plural_verb'],
    ['Last night I eat pho.', 'Last night I ate pho.', 'past_simple', 'past_time_not_perfect'],
    ['He didn’t went home.', 'He didn’t go home.', 'base_after_do', 'third_person'],
    ['I am agree with you.', 'I agree with you.', 'extra_be', 'missing_be'],
    ['What you do?', 'What do you do?', 'question_order', 'extra_be'],
    ['The news are bad.', 'The news is bad.', 'uncountable', 'plural_noun'],
    ['I am agree.', 'I agree.', 'extra_be', 'past_simple'],
    [
      'He explained me the rule.',
      'He explained to me the rule.',
      'say_tell_explain',
      'to_after_verb',
    ],
    ['It is becoming it.', 'It is becoming.', 'natural_phrase', 'ed_or_ing'],
    [
      'He is part-time since May.',
      'He is part-time worker since May.',
      'natural_phrase',
      'plural_noun',
    ],
    [
      'He explained me the rule.',
      'He explained to me the rule.',
      'say_tell_explain',
      'to_for_purpose',
    ],
    ['It is becoming it.', 'It is becoming.', 'natural_phrase', 'ing_after_preposition'],
    ['I insisted to pay.', 'I insisted on paying.', 'ing_after_preposition', 'to_for_purpose'],
    ['The better I am becoming it.', 'The better I am becoming.', 'natural_phrase', 'comparison'],
    ['She kind.', 'She is kind.', 'missing_be', 'extra_be'],
    ['She work here.', 'She works here.', 'third_person', 'plural_verb'],
    ['I bought car.', 'I bought a car.', 'missing_article', 'extra_article'],
    [
      'Despite of the rain, we left.',
      'Despite the rain, we left.',
      'no_preposition',
      'extra_article',
    ],
  ])('%s → %s can be %s, never %s', (message, rewritten, possible, not) => {
    const [edit] = sentenceEdits(message, rewritten);
    if (!edit) throw new Error('no edit');
    expect(possibleNotes(edit)).toContain(possible);
    expect(possibleNotes(edit)).not.toContain(not);
  });

  it('keeps every written reason short enough to be shown with the changed words', () => {
    for (const { vi } of Object.values(GRAMMAR_NOTES)) expect(vi.length).toBeLessThan(220);
  });
});
