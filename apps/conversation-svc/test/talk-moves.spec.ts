import type { CefrLevel } from '@echo-lingo/contracts';

import { learnerState } from '../src/turns/moves/learner-state';
import { chooseMove } from '../src/turns/moves/talk-moves';

const said = 'I watched a film with my brother.';
const move = (input: string, turnCount = 3, before = said, level: CefrLevel = 'B1') =>
  chooseMove(learnerState(level, input, before), turnCount).name;

describe('chooseMove', () => {
  it('starts with a short reply, then takes turns while nothing special is going on', () => {
    expect(move(said, 0, '')).toBe('chat');
    expect([1, 2, 3, 4, 5].map((turn) => move(said, turn))).toEqual([
      'story',
      'opinion',
      'short',
      'imagine',
      'story',
    ]);
  });

  it('comforts after sad news, also one turn later', () => {
    const news = 'My grandmother died last month.';
    expect(move(news, 0, '')).toBe('comfort');
    expect(move('She was very kind.', 2, news)).toBe('comfort');
    expect(move('My mother is in the hospital now.')).toBe('comfort');
    expect(move('Can you tell me a story?', 2, news)).toBe('story');
    expect(move('Do you like flowers?', 3, news)).toBe('answer');
    expect(move('My dog died. What should I do?', 2)).toBe('comfort');
    expect(move('I work at a hospital in Hue.')).not.toBe('comfort');
  });

  it.each(["I don't know.", 'I have no idea', 'It is hard to explain.'])(
    'helps after "%s"',
    (input) => {
      expect(move(input, 1)).toBe('help');
    },
  );

  it('helps after two very short answers, and asks again after one', () => {
    expect(move('Yes.', 3, 'It was good.')).toBe('help');
    expect(move('Yes.', 3)).toBe('chat');
    expect(move('Yes.', 0, '')).toBe('chat');
  });

  it('answers a question instead of a story or a comment, and tells its own when asked back', () => {
    expect([1, 3, 4].map((turn) => move('Do you like tea?', turn))).toEqual([
      'answer',
      'answer',
      'answer',
    ]);
    expect(move('What about you?', 3)).toBe('answer');
    expect(move("I don't know, what do you think?", 3)).toBe('answer');
    expect(move('I like tea. How about you?', 1)).toBe('story');
    expect(move('Tell me more!', 3)).toBe('story');
  });

  it('follows a learner who begins to tell a lot for their level, not every time', () => {
    const long =
      'Last night I go to the night market with my sister and we eat grilled corn there.';
    expect(move(long, 1, said, 'A1')).toBe('follow');
    expect(move(long, 1, said, 'B2')).toBe('story');
    expect(move(long, 2, long, 'A1')).toBe('opinion');
    expect(move(`I don't know why, but ${long}`, 1, said, 'A1')).toBe('follow');
  });
});
