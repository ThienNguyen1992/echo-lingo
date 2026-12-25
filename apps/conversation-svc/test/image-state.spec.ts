import type { ImageCandidate } from '@echo-lingo/contracts';

import { fakeCandidate } from '../src/images/fake-image.finder';
import { buildImageState } from '../src/images/image-state';
import { pickUnseen } from '../src/images/pick-unseen';
import type { MessageImageRecord } from '../src/persistence/records';

// T023 (feature 007, research R1, R4): what the history says about pictures, and which photo is new.

const row = (
  messageId: string,
  position: number,
  subject = 'my khe beach',
): MessageImageRecord => ({
  id: `${messageId}-${position}`,
  messageId,
  position,
  kind: 'stock',
  provider: 'unsplash',
  providerImageId: `p${position}`,
  url: `https://images.unsplash.com/p${position}`,
  thumbUrl: `https://images.unsplash.com/p${position}?w=400`,
  width: 4000,
  height: 2667,
  alt: 'alt',
  photographer: 'Lan',
  photographerUrl: 'https://unsplash.com/@lan',
  pageUrl: 'https://unsplash.com/photos/p',
  subject,
  reportUrl: null,
  createdAt: new Date(0),
});
const partner = (id: string, state = 'complete') => ({ id, author: 'partner' as const, state });
const learner = (id: string) => ({ id, author: 'learner' as const, state: 'complete' });
const rows = (entries: Record<string, MessageImageRecord[]>) => new Map(Object.entries(entries));

describe('buildImageState', () => {
  it('has nothing to say for a history without pictures', () => {
    const state = buildImageState([partner('p1'), learner('l1')], rows({}));
    expect(state).toEqual({ shownRecently: false, current: [], lastSubject: null, upload: null });
  });

  it('counts a picture in either of the last two partner messages as shown recently', () => {
    const messages = [partner('p1'), learner('l1'), partner('p2'), learner('l2')];
    expect(buildImageState(messages, rows({ p2: [row('p2', 0)] })).shownRecently).toBe(true);
    expect(buildImageState(messages, rows({ p1: [row('p1', 0)] })).shownRecently).toBe(true);
  });

  it('forgets a picture three partner messages back', () => {
    const messages = [partner('p1'), partner('p2'), partner('p3')];
    const state = buildImageState(messages, rows({ p1: [row('p1', 0)] }));
    expect(state.shownRecently).toBe(false);
    expect(state.current.map((r) => r.id)).toEqual(['p1-0']);
  });

  it('takes the pictures of the newest partner message that has some, by position', () => {
    const messages = [partner('p1'), partner('p2'), partner('p3')];
    const state = buildImageState(
      messages,
      rows({ p1: [row('p1', 0, 'old')], p2: [row('p2', 1, 'louvre'), row('p2', 0, 'eiffel')] }),
    );
    expect(state.current.map((r) => r.id)).toEqual(['p2-0', 'p2-1']);
    expect(state.lastSubject).toBe('eiffel');
  });

  it('ignores a stopped partner message, and an upload mark under a partner message', () => {
    const upload = { ...row('p1', 0), kind: 'upload' as const };
    const state = buildImageState(
      [partner('p1'), partner('p2', 'stopped')],
      rows({ p1: [upload], p2: [row('p2', 0)] }),
    );
    expect(state).toEqual({ shownRecently: false, current: [], lastSubject: null, upload: null });
  });

  it('makes the learner’s own photo the current picture while no stock picture came after it', () => {
    const own = { ...row('l1', 0), kind: 'upload' as const, id: 'own-1' };
    const messages = [partner('p1'), learner('l1'), partner('p2')];
    const stockBefore = buildImageState(messages, rows({ p1: [row('p1', 0)], l1: [own] }));
    expect(stockBefore.upload).toEqual({ id: 'own-1' });
    expect(stockBefore.current.map((r) => r.id)).toEqual(['p1-0']); // what "another picture" means is kept
    const stockAfter = buildImageState(
      messages,
      rows({ p1: [row('p1', 0)], l1: [own], p2: [row('p2', 0)] }),
    );
    expect(stockAfter.upload).toBeNull();
  });

  it('does not count a photo whose message was not complete', () => {
    const own = { ...row('l1', 0), kind: 'upload' as const, id: 'own-1' };
    const failed = { id: 'l1', author: 'learner' as const, state: 'failed' };
    expect(buildImageState([failed], rows({ l1: [own] })).upload).toBeNull();
  });
});

const photo = (id: string, provider: ImageCandidate['provider'] = 'unsplash'): ImageCandidate => ({
  ...fakeCandidate('x', 1),
  provider,
  imageId: id,
});

describe('pickUnseen', () => {
  const list = [photo('a'), photo('b'), photo('c'), photo('d')];

  it('takes the first unseen photo in the service order', () => {
    expect(pickUnseen(list, [], 1).map((p) => p.imageId)).toEqual(['a']);
    expect(
      pickUnseen(list, [{ provider: 'unsplash', providerImageId: 'a' }], 1).map((p) => p.imageId),
    ).toEqual(['b']);
  });

  it('treats the same id of another service as another photo', () => {
    const seen = [{ provider: 'pexels' as const, providerImageId: 'a' }];
    expect(pickUnseen(list, seen, 1)[0]?.imageId).toBe('a');
  });

  it('gives at most `count`, never the same photo twice, and nothing when all were seen', () => {
    expect(pickUnseen([...list, photo('a')], [], 3).map((p) => p.imageId)).toEqual(['a', 'b', 'c']);
    expect(pickUnseen(list, [], 0)).toEqual([]);
    const all = list.map((p) => ({ provider: p.provider, providerImageId: p.imageId }));
    expect(pickUnseen(list, all, 3)).toEqual([]);
  });
});
