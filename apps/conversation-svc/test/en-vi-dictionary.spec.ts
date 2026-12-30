import { dictionaryEntries, isMisspelled } from '../src/dictionary/en-vi-dictionary';

describe('the English–Vietnamese dictionary', () => {
  it('gives the meanings of a word, and of the word it is a form of', () => {
    expect(dictionaryEntries('Homesick')).toEqual(['adj: Nhớ nhà, nhớ quê hương.']);
    expect(dictionaryEntries('went')).toContain('verb: Đi, đi đến, đi tới.');
    expect(dictionaryEntries('xyzzyx')).toEqual([]);
  });

  it.each(['rhthym', 'girfriend', 'Languaje.', 'approximatly', 'importatnt'])(
    'finds that "%s" is misspelled',
    (word) => expect(isMisspelled(word)).toBe(true),
  );

  // Real words and forms, and forms that do not exist because of the grammar.
  it.each([
    ...['eat', 'made', 'having', 'families', 'chatting', 'part-time', "hasn't", 'go to', ''],
    ...['informations', 'drived', 'goed', 'peoples'],
  ])('leaves "%s" to the grammar', (word) => expect(isMisspelled(word)).toBe(false));
});
