import type { CefrLevel, VideoCandidate } from '@echo-lingo/contracts';

import { VideoFinder } from './video-finder';
import type { VideoFindOutcome } from './video-finder';

export interface FindCall {
  topic: string;
  level: CefrLevel;
  userId: string;
}

const FAKE_VIDEO: VideoCandidate = {
  videoId: 'fakeFinder01',
  title: 'A fake video about the topic',
  channel: 'Fake Channel',
  durationSec: 300,
  thumbnailUrl: 'https://i.ytimg.com/vi/fakeFinder01/hqdefault.jpg',
  hasCaptions: true,
  description: 'A fake description of the video.',
};

/**
 * Fake of media-svc for tests (constitution Principle III): answers one fixed video, or the
 * outcome the test set, and remembers every call so a test can prove what was searched and for
 * whom.
 */
export class FakeVideoFinder extends VideoFinder {
  readonly calls: FindCall[] = [];
  /** What the next calls answer; the default is one fixed video. */
  outcome: VideoFindOutcome | ((call: FindCall) => VideoFindOutcome) = {
    status: 'ok',
    videos: [FAKE_VIDEO],
  };
  /** Set to make the call throw, like a bug would. */
  failure?: Error;
  /** Set to make the call never answer, like a service that does not respond. */
  hang = false;

  async find(topic: string, level: CefrLevel, userId: string): Promise<VideoFindOutcome> {
    const call = { topic, level, userId };
    this.calls.push(call);
    if (this.failure) throw this.failure;
    if (this.hang) await new Promise<never>(() => undefined);
    return typeof this.outcome === 'function' ? this.outcome(call) : this.outcome;
  }
}
