import { hasForeignWord, isMostlyVietnamese } from '../src/common/vietnamese';

describe('isMostlyVietnamese', () => {
  it.each([
    '"Bí mật" trong tiếng Anh là "secret".',
    '"Reluctant" nghĩa là miễn cưỡng, không thật sự muốn làm.',
    'Câu này dùng khi bạn từ chối lịch sự.',
  ])('a Vietnamese explanation: %s', (sentence) => {
    expect(isMostlyVietnamese(sentence)).toBe(true);
  });

  it.each([
    'Can you keep a secret?',
    'Did you eat phở in Hanoi last week?',
    'A café? Lovely.',
    '…',
  ])('not: %s', (sentence) => {
    expect(isMostlyVietnamese(sentence)).toBe(false);
  });
});

describe('hasForeignWord', () => {
  it.each(['trong khi, nhanh', 'nghi ngơi; quen (với)', 'xe hơi', 'ăn hết 2 bát'])(
    'no: %s',
    (text) => {
      expect(hasForeignWord(text)).toBe(false);
    },
  );

  it.each(['completely mới', 'bored with; chán', 'happy with sadness'])('yes: %s', (text) => {
    expect(hasForeignWord(text)).toBe(true);
  });
});
