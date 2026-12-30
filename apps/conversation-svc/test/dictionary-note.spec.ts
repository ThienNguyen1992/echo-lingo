import { dictionaryNote } from '../src/explanations/dictionary-note';
import { PromptBundle } from '../src/prompts/prompt-bundle';

const note = (learner: string) => dictionaryNote(PromptBundle.load(), learner);

describe('the dictionary note under a question about a word', () => {
  it.each(['Từ "homesick" nghĩa là gì?', 'homesick là gì vậy bạn?', 'Giải thích từ “homesick” đi'])(
    'gives the meanings for: %s',
    (learner) => {
      expect(note(learner)).toContain('"homesick" nghĩa là …');
      expect(note(learner)).toContain('adj: Nhớ nhà, nhớ quê hương.');
    },
  );

  it.each([
    'Con mèo tiếng Anh là gì?',
    '"Thang máy" tiếng Anh là gì?',
    'Từ "xyzzyx" là gì?',
    'Bạn tên là gì?',
  ])('is not there for: %s', (learner) => expect(note(learner)).toBeUndefined());
});
