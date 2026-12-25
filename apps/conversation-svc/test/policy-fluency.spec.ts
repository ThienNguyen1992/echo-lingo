import type { MistakeCategory } from '@echo-lingo/contracts';

import type { AnalysedMistake } from '../src/corrections/analysis-schema';
import { BalancedPolicy } from '../src/corrections/policies/balanced.policy';
import { FluencyFirstPolicy } from '../src/corrections/policies/fluency-first.policy';
import { PolicyRegistry } from '../src/corrections/policies/policy-registry';

// T035 (feature 012, US3): Fluency First never shows a card (FR-013).

const mistake = (category: MistakeCategory, changesMeaning: boolean): AnalysedMistake => ({
  wrong: 'x',
  corrected: 'x',
  natural: 'x',
  explanationVi: 'x',
  kind: 'grammar',
  category,
  rule: null,
  changesMeaning,
});

describe('FluencyFirstPolicy', () => {
  const policy = new FluencyFirstPolicy();
  const NONE = { shown: [], hiddenCount: 0 };

  it('is the policy of fluency_first', () => {
    expect(policy.mode).toBe('fluency_first');
  });

  it('shows nothing for a message without mistakes', () => {
    expect(policy.decide({ mistakes: [], earlier: new Map() })).toEqual(NONE);
  });

  it('shows nothing, whatever the mistakes: even one that changes the meaning', () => {
    const mistakes = [mistake('tense', true), mistake('article', false), mistake('other', true)];
    expect(policy.decide({ mistakes, earlier: new Map() })).toEqual(NONE);
  });

  it('shows nothing for a kind of mistake the learner keeps making', () => {
    const earlier = new Map<MistakeCategory, number>([['article', 9]]);
    expect(policy.decide({ mistakes: [mistake('article', false)], earlier })).toEqual(NONE);
  });

  it('does not report a hidden count: nothing was held back by a limit', () => {
    const mistakes = Array.from({ length: 5 }, () => mistake('tense', true));
    expect(policy.decide({ mistakes, earlier: new Map() }).hiddenCount).toBe(0);
  });
});

describe('PolicyRegistry with Fluency First', () => {
  const registry = new PolicyRegistry([new FluencyFirstPolicy(), new BalancedPolicy()]);

  it('finds each mode its own policy', () => {
    expect(registry.find('fluency_first')).toBeInstanceOf(FluencyFirstPolicy);
    expect(registry.find('balanced')).toBeInstanceOf(BalancedPolicy);
  });
});
