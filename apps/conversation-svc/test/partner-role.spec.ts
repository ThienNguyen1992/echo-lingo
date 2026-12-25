import type { TopicSnapshot } from '@echo-lingo/contracts';

import type { ConversationModeStrategy } from '../src/modes/conversation-mode.strategy';
import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { ImageTalkMode } from '../src/modes/image-talk.mode';
import { LibraryTopicMode } from '../src/modes/library-topic.mode';
import { OwnTopicMode } from '../src/modes/own-topic.mode';

// T005 (feature 009, US4): the role is a fixed rule of the mode, from the scenario.

const scenario = (over: Partial<TopicSnapshot['scenario']> = {}): TopicSnapshot['scenario'] => ({
  partnerRole: 'a waiter',
  learnerRole: 'a customer',
  setting: 'a small cafe',
  goals: ['Order a drink', 'Ask for the bill'],
  ...over,
});

const free = new FreeTalkMode();
const library = new LibraryTopicMode();
const own = new OwnTopicMode();

describe('partnerRole', () => {
  it('gives free talk the Conversation Partner', () => {
    expect(free.partnerRole()).toBe('partner');
  });

  it('gives a library topic, an own topic and image talk the English Tutor', () => {
    expect(library.partnerRole(scenario())).toBe('tutor');
    expect(own.partnerRole(scenario())).toBe('tutor');
    expect(new ImageTalkMode().partnerRole()).toBe('tutor');
  });

  it.each([
    ['the partner role', { partnerRole: 'an Interviewer at a bank' }],
    ['the learner role', { learnerRole: 'a job interview candidate' }],
    ['the setting', { setting: 'A job INTERVIEW room' }],
    ['a goal', { goals: ['Answer an interview question'] }],
  ])('gives an interview in %s the Interviewer', (_where, change) => {
    expect(library.partnerRole(scenario(change))).toBe('interviewer');
    expect(own.partnerRole(scenario(change))).toBe('interviewer');
  });

  it('does not let a free talk become an interviewer', () => {
    const mode: ConversationModeStrategy = free;
    expect(mode.partnerRole(scenario({ setting: 'interview' }))).toBe('partner');
  });

  it('keeps the kind of topic each mode is about', () => {
    expect([library.topicKind, own.topicKind, free.topicKind]).toEqual(['library', 'own', null]);
  });
});
