import { VIDEO_LIMITS } from '@echo-lingo/contracts';
import type { VideoCandidate } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { normaliseTopic } from './normalise-topic';
import { VideoQuotaExhausted, VideoSearcher, VideoUnavailable } from './video-searcher';
import type { VideoSearchContext, VideoSearchOutcome } from './video-searcher';

const THUMB = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

function video(
  videoId: string,
  title: string,
  durationSec: number,
  hasCaptions = true,
): VideoCandidate {
  return {
    videoId,
    title,
    channel: 'Fake Channel',
    durationSec,
    thumbnailUrl: THUMB(videoId),
    hasCaptions,
    description: `A short fake video: ${title}.`,
  };
}

/** Topics the fake knows: a word of the topic selects the videos. Everything else gets a default. */
const KNOWN: ReadonlyArray<{ word: string; videos: VideoCandidate[] }> = [
  {
    word: 'pho',
    videos: [
      video('fakePho0002', 'Pho broth, step by step', 480),
      video('fakePho0003', 'A long guide to Vietnamese soups', 1100, false),
      video('fakePho0001', 'How pho is made in Hanoi', 240),
    ],
  },
  {
    word: 'sushi',
    videos: [
      video('fakeSushi01', 'How sushi is made', 300),
      video('fakeSushi02', 'A sushi chef at work', 590),
    ],
  },
];

/** Word of the topic that makes the fake find nothing / fail (for tests and local runs). */
export const FAKE_NOTHING = 'nothing';
export const FAKE_QUOTA = 'quota';
export const FAKE_DOWN = 'unavailable';

/**
 * Fake of the video service (constitution Principle III): fixed videos for a few topic words,
 * an empty answer for "nothing", scripted failures for "quota" and "unavailable". Used by the
 * tests, by CI and by a local run without a YouTube key. Counts its calls so tests can prove
 * that a cached topic made no second search.
 */
@Injectable()
export class FakeVideoSearcher extends VideoSearcher {
  calls = 0;
  readonly topics: string[] = [];

  async search(topic: string, _context: VideoSearchContext): Promise<VideoSearchOutcome> {
    this.calls += 1;
    this.topics.push(topic);
    const words = normaliseTopic(topic).split(' ');
    if (words.includes(FAKE_QUOTA)) throw new VideoQuotaExhausted();
    if (words.includes(FAKE_DOWN)) throw new VideoUnavailable();
    if (words.includes(FAKE_NOTHING)) return { candidates: [], source: 'api' };
    const known = KNOWN.find((entry) => words.includes(entry.word));
    const candidates = known?.videos ?? [
      video('fakeDefault1', `An introduction to ${topic}`.slice(0, VIDEO_LIMITS.TITLE_MAX), 420),
    ];
    return { candidates, source: 'api' };
  }
}
