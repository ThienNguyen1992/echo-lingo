import type { VideoCandidate } from '@echo-lingo/contracts';

import { selectForLevel } from '../src/videos/select-for-level';

// T007 (feature 006, FR-007, FR-010, FR-015): up to three, by level, captions first.
function make(id: string, durationSec: number, hasCaptions = true): VideoCandidate {
  return {
    videoId: id,
    title: id,
    channel: 'c',
    durationSec,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    hasCaptions,
    description: '',
  };
}

const ids = (videos: VideoCandidate[]) => videos.map((video) => video.videoId);

describe('selectForLevel', () => {
  const list = [
    make('long18', 18 * 60),
    make('mid08', 8 * 60),
    make('short3', 3 * 60),
    make('short4nocap', 4 * 60, false),
    make('mid09', 9 * 60),
  ];

  it('prefers videos up to 5 minutes for A1 and A2', () => {
    expect(ids(selectForLevel(list, 'A1'))).toEqual(['short3', 'short4nocap', 'long18']);
    expect(ids(selectForLevel(list, 'A2'))).toEqual(ids(selectForLevel(list, 'A1')));
  });

  it('prefers videos up to 10 minutes for B1 and B2, in order of relevance', () => {
    expect(ids(selectForLevel(list, 'B1'))).toEqual(['mid08', 'short3', 'mid09']);
  });

  it('keeps the order of relevance for C1 and C2', () => {
    expect(ids(selectForLevel(list, 'C2'))).toEqual(['long18', 'mid08', 'short3']);
  });

  it('puts captioned videos first within the preferred length', () => {
    const mixed = [make('a', 120, false), make('b', 130, true)];
    expect(ids(selectForLevel(mixed, 'A1'))).toEqual(['b', 'a']);
  });

  it('puts clips under a minute last, and still uses them when nothing else exists', () => {
    const clips = [make('clip19', 19), make('clip59', 59)];
    expect(
      ids(selectForLevel([...clips, make('min1', 60, false), make('mid08', 480)], 'A2')),
    ).toEqual(['min1', 'mid08', 'clip19']);
    expect(ids(selectForLevel(clips, 'A2'))).toEqual(['clip19', 'clip59']);
  });

  it('returns at most three and never a video over 20 minutes', () => {
    const many = [make('x1', 60), make('x2', 70), make('x3', 80), make('x4', 90)];
    expect(selectForLevel(many, 'B1')).toHaveLength(3);
    expect(ids(selectForLevel([make('huge', 1201), make('zero', 0)], 'C2'))).toEqual([]);
  });

  it('gives the same candidates a different choice for different levels (FR-015)', () => {
    expect(ids(selectForLevel(list, 'A1'))).not.toEqual(ids(selectForLevel(list, 'C1')));
  });

  it('does not change the list it was given', () => {
    const copy = [...list];
    selectForLevel(list, 'A1');
    expect(list).toEqual(copy);
  });
});
