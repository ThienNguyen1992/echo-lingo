import type { MistakeCategory } from '@echo-lingo/contracts';

import type { AnalysedMistake } from '../src/corrections/analysis-schema';
import { AccuracyFirstPolicy } from '../src/corrections/policies/accuracy-first.policy';
import { BalancedPolicy } from '../src/corrections/policies/balanced.policy';
import { FluencyFirstPolicy } from '../src/corrections/policies/fluency-first.policy';
import { PolicyRegistry } from '../src/corrections/policies/policy-registry';

// T045 (feature 012, US4): Accuracy First shows every mistake, at most three, in sentence order
// (FR-014).

const mistake = (
  wrong: string,
  over: Partial<Record<keyof AnalysedMistake, unknown>> = {},
): AnalysedMistake =>
  ({
    wrong,
    corrected: 'x',
    natural: 'x',
    explanationVi: 'x',
    kind: 'grammar',
    category: 'tense' as MistakeCategory,
    changesMeaning: false,
    ...over,
  }) as AnalysedMistake;

describe('AccuracyFirstPolicy', () => {
  const policy = new AccuracyFirstPolicy();
  const decide = (mistakes: AnalysedMistake[]) => policy.decide({ mistakes, earlier: new Map() });

  it('is the policy of accuracy_first', () => {
    expect(policy.mode).toBe('accuracy_first');
  });

  it('shows nothing for a message without mistakes', () => {
    expect(decide([])).toEqual({ shown: [], hiddenCount: 0 });
  });

  it('shows every grammar and wording mistake, in the order of the sentence', () => {
    const mistakes = [mistake('a'), mistake('b', { kind: 'wording', category: 'word_choice' })];
    expect(decide(mistakes)).toEqual({ shown: [0, 1], hiddenCount: 0 });
  });

  it('shows even a small mistake of a kind never made before (no importance needed)', () => {
    expect(decide([mistake('a', { category: 'article' })])).toEqual({ shown: [0], hiddenCount: 0 });
  });

  it('shows three of three and no hidden count', () => {
    expect(decide([mistake('a'), mistake('b'), mistake('c')])).toEqual({
      shown: [0, 1, 2],
      hiddenCount: 0,
    });
  });

  it('shows three of four and counts the one left out', () => {
    expect(decide([mistake('a'), mistake('b'), mistake('c'), mistake('d')])).toEqual({
      shown: [0, 1, 2],
      hiddenCount: 1,
    });
  });

  it('keeps the most serious three, but still shows them in sentence order', () => {
    const mistakes = [
      mistake('a'),
      mistake('b', { changesMeaning: true }),
      mistake('c'),
      mistake('d', { changesMeaning: true }),
      mistake('e', { changesMeaning: true }),
    ];
    // b, d and e change the meaning: they win the three places; a and c are saved without a card.
    expect(decide(mistakes)).toEqual({ shown: [1, 3, 4], hiddenCount: 2 });
  });

  it('fills the places left by serious mistakes with the earliest of the others', () => {
    const mistakes = [
      mistake('a'),
      mistake('b'),
      mistake('c', { changesMeaning: true }),
      mistake('d'),
    ];
    expect(decide(mistakes)).toEqual({ shown: [0, 1, 2], hiddenCount: 1 });
  });

  it('lets a pronunciation mistake through when the turn has one', () => {
    const mistakes = [
      mistake('a'),
      mistake('thought', { kind: 'pronunciation', category: 'other' }),
    ];
    expect(decide(mistakes)).toEqual({ shown: [0, 1], hiddenCount: 0 });
  });

  it('does not look at what the learner got wrong before', () => {
    const earlier = new Map<MistakeCategory, number>([['tense', 9]]);
    expect(policy.decide({ mistakes: [mistake('a')], earlier })).toEqual({
      shown: [0],
      hiddenCount: 0,
    });
  });
});

describe('PolicyRegistry with all three modes', () => {
  const registry = new PolicyRegistry([
    new FluencyFirstPolicy(),
    new BalancedPolicy(),
    new AccuracyFirstPolicy(),
  ]);

  it('finds each mode its own policy', () => {
    expect(registry.find('fluency_first')).toBeInstanceOf(FluencyFirstPolicy);
    expect(registry.find('balanced')).toBeInstanceOf(BalancedPolicy);
    expect(registry.find('accuracy_first')).toBeInstanceOf(AccuracyFirstPolicy);
  });
});
