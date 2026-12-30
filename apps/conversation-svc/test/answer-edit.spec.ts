import { changesPerson, fitsQuestionOnly, questionBefore } from '../src/corrections/answer-edit';
import type { SentenceEdit } from '../src/corrections/sentence-edits';

const edit = (wrong: string, right: string) =>
  ({ wrong: { words: wrong }, right: { words: right } }) as SentenceEdit;

describe('fitsQuestionOnly', () => {
  it.each([
    ['go', 'went'],
    ['ate', 'will eat'],
    ['is', 'was'],
    ['don’t know', "didn't know"],
    ['found', 'am going to find'],
    ['He is', 'She is'],
  ])('takes another form or person: %s → %s', (wrong, right) =>
    expect(fitsQuestionOnly(edit(wrong, right))).toBe(true),
  );

  it.each([
    ['have', 'will have'],
    ['life', 'life was'],
    ['live', 'grew up'],
    ['I become', 'he becomes'],
    ['them', 'there'],
    ['go', 'did'],
  ])('leaves out more or other words: %s → %s', (wrong, right) =>
    expect(fitsQuestionOnly(edit(wrong, right))).toBe(false),
  );

  it('tells a person from a verb', () => {
    expect(changesPerson(edit('He is', 'She is'))).toBe(true);
    expect(changesPerson(edit('go', 'went'))).toBe(false);
  });
});

describe('questionBefore', () => {
  it('is the last question of the partner, when the partner spoke last', () => {
    const text = 'Do you cook? I love soup. What did you eat yesterday? Tell me!';
    expect(questionBefore([{ role: 'partner', text }])).toBe('What did you eat yesterday?');
    expect(questionBefore([{ role: 'partner', text: 'Tell me more.' }])).toBeUndefined();
    expect(questionBefore([{ role: 'learner', text }])).toBeUndefined();
    expect(questionBefore([])).toBeUndefined();
  });
});
