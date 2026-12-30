import { MISTAKE_CATEGORIES } from '@echo-lingo/contracts';

import {
  ANALYSIS_JSON_SCHEMA,
  AnalysedMistake,
  AnalysisEnvelope,
  acceptableMistakes,
  normaliseText,
  wholeCorrection,
} from '../src/corrections/analysis-schema';

// T011 (feature 012): what is accepted from the model's answer (research R3).

const MESSAGE = 'Yesterday I go to the supermarket.';
const item = (over: Record<string, unknown> = {}) => ({
  wrong: 'I go',
  corrected: 'Yesterday I went to the supermarket.',
  natural: 'I went grocery shopping yesterday.',
  explanationVi: 'Dùng quá khứ đơn khi nói về việc đã xảy ra.',
  kind: 'grammar',
  category: 'tense',
  changesMeaning: true,
  ...over,
});

describe('AnalysedMistake', () => {
  it('accepts a complete item and trims its texts', () => {
    expect(AnalysedMistake.parse(item({ wrong: '  I go  ' })).wrong).toBe('I go');
  });

  it('may only be grammar or wording, never pronunciation (FR-011)', () => {
    expect(AnalysedMistake.safeParse(item({ kind: 'wording' })).success).toBe(true);
    expect(AnalysedMistake.safeParse(item({ kind: 'pronunciation' })).success).toBe(false);
  });

  it.each([
    ['empty wrong', { wrong: '   ' }],
    ['wrong over 300', { wrong: 'a'.repeat(301) }],
    ['corrected over 1000', { corrected: 'a'.repeat(1001) }],
    ['natural over 1000', { natural: 'a'.repeat(1001) }],
    ['explanation over 400', { explanationVi: 'a'.repeat(401) }],
    ['empty explanation', { explanationVi: '' }],
    ['unknown category', { category: 'spelling' }],
    ['changesMeaning as text', { changesMeaning: 'yes' }],
  ])('refuses %s', (_name, over) => {
    expect(AnalysedMistake.safeParse(item(over)).success).toBe(false);
  });

  it('offers the model the shape, with every category', () => {
    const text = JSON.stringify(ANALYSIS_JSON_SCHEMA);
    for (const category of MISTAKE_CATEGORIES) expect(text).toContain(category);
    expect(text).toContain('changesMeaning');
    expect(text).not.toContain('pronunciation');
  });
});

describe('AnalysisEnvelope', () => {
  it('takes a list of anything and refuses a missing or non-list `mistakes`', () => {
    expect(AnalysisEnvelope.safeParse({ mistakes: [1, 'a', {}] }).success).toBe(true);
    expect(AnalysisEnvelope.safeParse({ mistakes: 'none' }).success).toBe(false);
    expect(AnalysisEnvelope.safeParse({}).success).toBe(false);
    expect(AnalysisEnvelope.safeParse(null).success).toBe(false);
  });
});

describe('normaliseText', () => {
  it('ignores case, repeated spaces and punctuation at the ends', () => {
    expect(normaliseText('  Yesterday   I GO. ')).toBe('yesterday i go');
    expect(normaliseText('“Hello!”')).toBe('hello');
  });
});

describe('acceptableMistakes', () => {
  it('keeps a good item', () => {
    expect(acceptableMistakes(MESSAGE, [item()])).toHaveLength(1);
  });

  it('keeps no item when there are none, and the good ones when others are broken', () => {
    expect(acceptableMistakes(MESSAGE, [])).toEqual([]);
    const kept = acceptableMistakes(MESSAGE, [{ wrong: 1 }, null, 'x', item()]);
    expect(kept).toHaveLength(1);
  });

  it('drops an invented mistake: the wrong part is not in the message', () => {
    expect(acceptableMistakes(MESSAGE, [item({ wrong: 'we goes' })])).toEqual([]);
  });

  it('finds the wrong part whatever its case or spacing in the message', () => {
    expect(acceptableMistakes('yesterday   I  go there', [item({ wrong: 'I  GO' })])).toHaveLength(
      1,
    );
  });

  it('drops a correction that changes nothing', () => {
    expect(
      acceptableMistakes(MESSAGE, [item({ corrected: 'yesterday i go to the supermarket' })]),
    ).toEqual([]);
  });

  it('drops a correction of Vietnamese, keeps the English word for a Vietnamese one', () => {
    const message = 'I want to "tiết kiệm" money. Hôm qua mình đi biển với bạn.';
    const vietnamese = item({
      wrong: 'mình đi biển với bạn',
      corrected: 'Hôm qua mình đi biển cùng bạn.',
    });
    const english = item({ wrong: 'tiết kiệm', corrected: 'I want to save money.' });
    expect(acceptableMistakes(message, [vietnamese, english])).toMatchObject([english]);
  });

  it('drops a repeated item', () => {
    expect(acceptableMistakes(MESSAGE, [item(), item({ natural: 'Another way.' })])).toHaveLength(
      1,
    );
  });

  it('orders by place in the message and keeps at most 5', () => {
    const message = 'one two three four five six seven';
    const items = ['seven', 'six', 'five', 'four', 'three', 'two', 'one'].map((word) =>
      item({ wrong: word, corrected: `${message}!` + word }),
    );
    expect(acceptableMistakes(message, items).map((m) => m.wrong)).toEqual([
      'one',
      'two',
      'three',
      'four',
      'five',
    ]);
  });
});

describe('wholeCorrection', () => {
  const whole = (message: string, wrong: string, corrected: string) =>
    wholeCorrection(message, { wrong, corrected });

  it('puts a corrected part back into the message', () => {
    expect(whole('She is the most tall girl in my class.', 'the most tall', 'the tallest')).toBe(
      'She is the tallest girl in my class.',
    );
    expect(whole('Despite of the rain, we went out.', 'despite of', 'Despite')).toBe(
      'Despite the rain, we went out.',
    );
    expect(
      whole('She is married with a doctor.', 'is married with a doctor', 'is married to a doctor'),
    ).toBe('She is married to a doctor.');
    expect(whole('I paid it. I like it a lot.', 'I paid it.', 'I paid $& it.')).toBe(
      'I paid $& it. I like it a lot.',
    );
  });

  it('leaves a whole sentence, an unclear place and a longer rewrite as they are', () => {
    const fixed = 'Yesterday I went to the market.';
    expect(whole('Yesterday I go to the market.', 'go', fixed)).toBe(fixed);
    expect(whole('I was tired. Yesterday I go to the market with her.', 'go', fixed)).toBe(fixed);
    expect(whole('I am agree with you.', 'am agree', 'I agree with you.')).toBe(
      'I agree with you.',
    );
    expect(whole('Are you like it?', 'Are you like', 'Do you like it?')).toBe('Do you like it?');
    expect(whole('I go home and I go to bed very late.', 'go', 'went')).toBe('went');
    expect(whole('We are going to the park with an old friend.', 'a', 'the')).toBe('the');
  });
});
