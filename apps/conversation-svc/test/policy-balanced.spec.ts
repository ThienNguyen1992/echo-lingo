import type { MistakeCategory } from '@echo-lingo/contracts';

import type { AnalysedMistake } from '../src/corrections/analysis-schema';
import { BalancedPolicy } from '../src/corrections/policies/balanced.policy';
import { CORRECTION_POLICIES } from '../src/corrections/policies/correction-policy';
import { PolicyRegistry } from '../src/corrections/policies/policy-registry';

// T022 (feature 012, US1): which mistakes the Balanced mode shows (FR-014, research R4).

const mistake = (
  category: MistakeCategory,
  changesMeaning = false,
  wrong = category,
): AnalysedMistake => ({
  wrong,
  corrected: 'x',
  natural: 'x',
  explanationVi: 'x',
  kind: 'grammar',
  category,
  rule: null,
  changesMeaning,
});
const earlier = (counts: Partial<Record<MistakeCategory, number>> = {}) =>
  new Map(Object.entries(counts) as [MistakeCategory, number][]);

describe('BalancedPolicy', () => {
  const policy = new BalancedPolicy();

  it('is the policy of balanced', () => {
    expect(policy.mode).toBe('balanced');
  });

  it('shows a mistake that changes the meaning, even the first time', () => {
    expect(policy.decide({ mistakes: [mistake('tense', true)], earlier: earlier() })).toEqual({
      shown: [0],
      hiddenCount: 0,
    });
  });

  it('hides a first small mistake', () => {
    expect(policy.decide({ mistakes: [mistake('article')], earlier: earlier() })).toEqual({
      shown: [],
      hiddenCount: 0,
    });
  });

  it('shows the same kind of mistake the second time', () => {
    const decision = policy.decide({
      mistakes: [mistake('article')],
      earlier: earlier({ article: 1 }),
    });
    expect(decision).toEqual({ shown: [0], hiddenCount: 0 });
  });

  it('does not count a different kind of mistake as repeated', () => {
    const decision = policy.decide({
      mistakes: [mistake('article')],
      earlier: earlier({ tense: 3 }),
    });
    expect(decision.shown).toEqual([]);
  });

  it('a category with no earlier mistakes (dismissed ones are not counted) is not repeated', () => {
    // The repository leaves dismissed mistakes out of `earlier`; a zero or a missing entry is "new".
    expect(
      policy.decide({ mistakes: [mistake('article')], earlier: earlier({ article: 0 }) }).shown,
    ).toEqual([]);
  });

  it('never treats `other` as the same kind again', () => {
    const decision = policy.decide({
      mistakes: [mistake('other')],
      earlier: earlier({ other: 4 }),
    });
    expect(decision.shown).toEqual([]);
  });

  it('still shows an `other` mistake that changes the meaning', () => {
    expect(policy.decide({ mistakes: [mistake('other', true)], earlier: earlier() }).shown).toEqual(
      [0],
    );
  });

  it('shows at most one card: the one that changes the meaning goes before a repeated one', () => {
    const decision = policy.decide({
      mistakes: [mistake('article'), mistake('tense', true), mistake('preposition')],
      earlier: earlier({ article: 2 }),
    });
    expect(decision).toEqual({ shown: [1], hiddenCount: 1 });
  });

  it('among equally important mistakes the one earlier in the message wins', () => {
    const decision = policy.decide({
      mistakes: [mistake('article'), mistake('preposition')],
      earlier: earlier({ article: 1, preposition: 1 }),
    });
    expect(decision).toEqual({ shown: [0], hiddenCount: 1 });
    const meaning = policy.decide({
      mistakes: [mistake('word_order', true), mistake('tense', true)],
      earlier: earlier(),
    });
    expect(meaning).toEqual({ shown: [0], hiddenCount: 1 });
  });

  it('a message without mistakes has no card', () => {
    expect(policy.decide({ mistakes: [], earlier: earlier() })).toEqual({
      shown: [],
      hiddenCount: 0,
    });
  });

  it('never reports a hidden mistake that did not deserve a card', () => {
    const decision = policy.decide({
      mistakes: [mistake('article'), mistake('preposition'), mistake('pronoun')],
      earlier: earlier(),
    });
    expect(decision.hiddenCount).toBe(0);
  });
});

describe('PolicyRegistry', () => {
  const registry = new PolicyRegistry([new BalancedPolicy()]);

  it('finds the policy of a mode', () => {
    expect(registry.find('balanced')).toBeInstanceOf(BalancedPolicy);
  });

  it('has none for a mode that is not registered, or for no mode', () => {
    expect(registry.find('accuracy_first')).toBeUndefined();
    expect(registry.find(undefined)).toBeUndefined();
  });

  it('has a token to inject the list of policies', () => {
    expect(typeof CORRECTION_POLICIES).toBe('symbol');
  });
});
