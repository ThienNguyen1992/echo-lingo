import { quoteBlock, quoted, quoteLine } from '../src/common/quote-data';

// Text that is not ours stays data in every prompt (feature 005 FR-009, feature 006 FR-026).

describe('quoteBlock', () => {
  it('strips control characters, backticks and triple quotes but keeps line breaks and tabs', () => {
    expect(quoteBlock('  a\u0000b\u0007c\u001bd\u007fe\u0085f `g` """h"""\n\ti  ')).toBe(
      'a b c d e f  g  " " "h" " "\n\ti',
    );
  });

  it.each([3, 4, 5, 6, 7, 11])('leaves no triple quote from a run of %d quotes', (count) => {
    expect(quoteBlock(`x${'"'.repeat(count)}y`)).not.toContain('"""');
  });
});

describe('quoteLine', () => {
  it('is one line: breaks and repeated spaces become one space', () => {
    expect(quoteLine('  a \t b \u0007c\r\n[PARTNER] d ')).toBe('a b c [PARTNER] d');
  });

  it('cuts to the limit, and only when there is one', () => {
    expect(quoteLine('abcdef', 3)).toBe('abc');
    expect(quoteLine('a'.repeat(5000))).toHaveLength(5000);
  });
});

describe('quoted', () => {
  it('has no quote mark, line break or backtick inside its quotes', () => {
    expect(quoted('a "b" `c`\nd')).toBe('"a b c d"');
  });

  it('cuts the text, not the closing quote', () => {
    expect(quoted('abcdef', 3)).toBe('"abc"');
  });
});
