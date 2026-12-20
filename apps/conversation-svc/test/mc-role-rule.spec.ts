import type { TopicSnapshot } from '@echo-lingo/contracts';

import { roleFor } from '../src/mc/role-rule';

// T005 (feature 009, US4): the role is a fixed rule from the mode and the scenario.

const scenario = (over: Partial<TopicSnapshot['scenario']> = {}): TopicSnapshot['scenario'] => ({
  partnerRole: 'a waiter',
  learnerRole: 'a customer',
  setting: 'a small cafe',
  goals: ['Order a drink', 'Ask for the bill'],
  ...over,
});

describe('roleFor', () => {
  it('gives free talk the Conversation Partner', () => {
    expect(roleFor('free', null)).toBe('partner');
  });

  it('gives a library topic, an own topic and image talk the English Tutor', () => {
    expect(roleFor('topic', scenario())).toBe('tutor');
    expect(roleFor('custom', scenario())).toBe('tutor');
    expect(roleFor('image', null)).toBe('tutor');
  });

  it.each([
    ['the partner role', { partnerRole: 'an Interviewer at a bank' }],
    ['the learner role', { learnerRole: 'a job interview candidate' }],
    ['the setting', { setting: 'A job INTERVIEW room' }],
    ['a goal', { goals: ['Answer an interview question'] }],
  ])('gives an interview in %s the Interviewer', (_where, change) => {
    expect(roleFor('topic', scenario(change))).toBe('interviewer');
    expect(roleFor('custom', scenario(change))).toBe('interviewer');
  });

  it('does not let a free talk become an interviewer', () => {
    expect(roleFor('free', scenario({ setting: 'interview' }))).toBe('partner');
  });
});
