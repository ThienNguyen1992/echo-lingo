import { buildVideoState } from '../src/videos/video-state';
import type { VideoStateMessage } from '../src/videos/video-state';

// T018 (feature 006, research R3, FR-004, FR-005): the offer state read from the stored history.

let counter = 0;
function partner(offer: string | null = null, state = 'complete'): VideoStateMessage {
  return { id: `p${counter++}`, author: 'partner', state, videoOfferTopic: offer };
}
function learner(): VideoStateMessage {
  return { id: `l${counter++}`, author: 'learner', state: 'complete', videoOfferTopic: null };
}
const none = new Set<string>();

describe('buildVideoState', () => {
  it('has nothing for an empty history or one without offers', () => {
    expect(buildVideoState([], none)).toEqual({ pendingOffer: null, declined: [] });
    expect(buildVideoState([partner(), learner(), partner()], none)).toEqual({
      pendingOffer: null,
      declined: [],
    });
  });

  it('has a pending offer when the last message is the partner offer', () => {
    const state = buildVideoState([partner(), learner(), partner('how pho is made')], none);
    expect(state).toEqual({ pendingOffer: 'how pho is made', declined: [] });
  });

  it('lets an offer expire once a later partner message exists', () => {
    const offer = partner('how pho is made');
    const state = buildVideoState([offer, learner(), partner()], none);
    expect(state.pendingOffer).toBeNull();
  });

  it('ignores a stopped offer', () => {
    const state = buildVideoState([learner(), partner('sushi', 'stopped')], none);
    expect(state).toEqual({ pendingOffer: null, declined: [] });
  });

  it('counts an offer answered without cards as declined, and one answered with cards as taken', () => {
    const offered = partner('how pho is made');
    const reply = partner();
    const declined = buildVideoState([offered, learner(), reply, learner(), partner()], none);
    expect(declined.declined).toEqual(['how pho is made']);
    const taken = buildVideoState(
      [offered, learner(), reply, learner(), partner()],
      new Set([reply.id]),
    );
    expect(taken.declined).toEqual([]);
  });

  it('does not count the pending offer as declined', () => {
    const state = buildVideoState([partner('sushi')], none);
    expect(state).toEqual({ pendingOffer: 'sushi', declined: [] });
  });

  it('forgets declined offers older than the last 8 messages', () => {
    const history = [partner('old topic'), learner(), partner()];
    for (let i = 0; i < 3; i += 1) history.push(learner(), partner());
    expect(history).toHaveLength(9);
    expect(buildVideoState(history, none).declined).toEqual([]);
    expect(buildVideoState(history.slice(1), none).declined).toEqual([]);
    const recent = [partner('recent topic'), ...history.slice(1, 7)];
    expect(buildVideoState(recent, none).declined).toEqual(['recent topic']);
  });

  it('lists a declined topic once and keeps the order of the offers', () => {
    const history = [
      partner('a'),
      learner(),
      partner('b'),
      learner(),
      partner('a'),
      learner(),
      partner(),
    ];
    expect(buildVideoState(history, none).declined).toEqual(['a', 'b']);
  });
});
