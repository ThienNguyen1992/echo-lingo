import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CLIENT_EVENTS,
  ClientPayloads,
  Message,
  SERVER_EVENTS,
  ServerPayloads,
  TURN_STREAM_EVENTS,
  TurnStreamEvent,
  VIDEO_ERROR_CODES,
  VIDEO_LIMITS,
  VideoCandidate,
  VideoCard,
  VideoSearchResult,
  VideoTopic,
  VideoUsage,
  VideoWatched,
  VideosEvent,
} from '../src/index.js';

// T002 (feature 006): shapes shared by media-svc, conversation-svc, the gateway and the web.

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const MESSAGE_ID = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

function fixture(name: string): unknown {
  const file = join(import.meta.dirname, '..', 'fixtures', 'video', name);
  return JSON.parse(readFileSync(file, 'utf8'));
}

const CANDIDATE = {
  videoId: 'dQw4w9WgXcQ',
  title: 'How pho is made',
  channel: 'Street Food Hanoi',
  durationSec: 412,
  thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  hasCaptions: true,
  description: 'A walk through a pho kitchen.',
};

function card(index: number) {
  return {
    videoId: CANDIDATE.videoId,
    title: CANDIDATE.title,
    channel: CANDIDATE.channel,
    durationSec: CANDIDATE.durationSec,
    thumbnailUrl: CANDIDATE.thumbnailUrl,
    hasCaptions: CANDIDATE.hasCaptions,
    id: `3b0f6a52-8d41-4c3e-9f2a-6d1e7b8c9a1${index}`,
    followedUp: false,
  };
}

describe('VideoCard', () => {
  it('parses the shared fixture and has no description', () => {
    const parsed = VideoCard.parse(fixture('video-card.json'));
    expect(parsed.title).toBe('How Vietnamese pho is made');
    expect(parsed).not.toHaveProperty('description');
  });

  it('defaults followedUp to false', () => {
    const withoutFlag: Record<string, unknown> = { ...card(0) };
    delete withoutFlag.followedUp;
    expect(VideoCard.parse(withoutFlag).followedUp).toBe(false);
  });

  it('refuses a video id that could break out of a player address', () => {
    for (const videoId of ['a/b', 'a b', '', 'x'.repeat(33), 'a"onload=1', '../x']) {
      expect(VideoCard.safeParse({ ...card(0), videoId }).success).toBe(false);
    }
  });

  it('keeps the length between 1 second and 20 minutes (FR-009)', () => {
    expect(VideoCard.safeParse({ ...card(0), durationSec: 0 }).success).toBe(false);
    expect(VideoCard.safeParse({ ...card(0), durationSec: 1201 }).success).toBe(false);
    expect(VideoCard.safeParse({ ...card(0), durationSec: 1200 }).success).toBe(true);
  });

  it('accepts a picture from YouTube only', () => {
    const bad = [
      'http://i.ytimg.com/vi/x/hq.jpg',
      'https://evil.example.com/x.jpg',
      'https://i.ytimg.com.evil.example.com/x.jpg',
      'not a url',
    ];
    for (const thumbnailUrl of bad) {
      expect(VideoCard.safeParse({ ...card(0), thumbnailUrl }).success).toBe(false);
    }
  });

  it('cuts nothing silently: a title or channel over the limit is refused', () => {
    expect(VideoCard.safeParse({ ...card(0), title: 'x'.repeat(201) }).success).toBe(false);
    expect(VideoCard.safeParse({ ...card(0), channel: 'x'.repeat(121) }).success).toBe(false);
  });
});

describe('VideoCandidate and VideoSearchResult', () => {
  it('parses the shared fixture', () => {
    const result = VideoSearchResult.parse(fixture('video-search-result.json'));
    expect(result.status).toBe('ok');
    expect(result.source).toBe('cache');
    expect(result.videos[0]?.description).toContain('pho');
  });

  it('allows none with an empty list', () => {
    expect(VideoSearchResult.parse({ status: 'none', source: 'api', videos: [] }).videos).toEqual(
      [],
    );
  });

  it('refuses more than three videos and unknown sources', () => {
    const videos = [CANDIDATE, CANDIDATE, CANDIDATE, CANDIDATE];
    expect(VideoSearchResult.safeParse({ status: 'ok', source: 'api', videos }).success).toBe(
      false,
    );
    expect(VideoSearchResult.safeParse({ status: 'ok', source: 'disk', videos: [] }).success).toBe(
      false,
    );
  });

  it('refuses a description over 300 characters', () => {
    expect(VideoCandidate.safeParse({ ...CANDIDATE, description: 'x'.repeat(301) }).success).toBe(
      false,
    );
  });

  it('parses the usage figures', () => {
    expect(
      VideoUsage.parse({ day: '2026-12-16', searches: 12, units: 1212, cacheHits: 31 }),
    ).toEqual({ day: '2026-12-16', searches: 12, units: 1212, cacheHits: 31 });
    expect(
      VideoUsage.safeParse({ day: 'today', searches: 0, units: 0, cacheHits: 0 }).success,
    ).toBe(false);
  });
});

describe('VideoTopic', () => {
  it('trims and refuses empty or long topics', () => {
    expect(VideoTopic.parse('  how pho is made  ')).toBe('how pho is made');
    expect(VideoTopic.safeParse('   ').success).toBe(false);
    expect(VideoTopic.safeParse('x'.repeat(VIDEO_LIMITS.TOPIC_MAX + 1)).success).toBe(false);
  });
});

describe('VideosEvent', () => {
  it('carries 1 to 3 cards', () => {
    expect(VideosEvent.safeParse({ cards: [] }).success).toBe(false);
    expect(VideosEvent.safeParse({ cards: [card(0), card(1), card(2)] }).success).toBe(true);
    expect(VideosEvent.safeParse({ cards: [card(0), card(1), card(2), card(3)] }).success).toBe(
      false,
    );
  });

  it('is a turn stream event and a socket event with the same cards', () => {
    expect(TURN_STREAM_EVENTS.VIDEOS).toBe('videos');
    expect(TurnStreamEvent.safeParse({ event: 'videos', data: { cards: [card(0)] } }).success).toBe(
      true,
    );
    const socket = ServerPayloads[SERVER_EVENTS.REPLY_VIDEOS];
    expect(socket.safeParse({ sessionId: SESSION_ID, cards: [card(0)] }).success).toBe(true);
    expect(socket.safeParse({ cards: [card(0)] }).success).toBe(false);
  });
});

describe('video:watched', () => {
  it('names the session, the message and the video', () => {
    const schema = ClientPayloads[CLIENT_EVENTS.VIDEO_WATCHED];
    const ok = { sessionId: SESSION_ID, messageId: MESSAGE_ID, videoId: 'dQw4w9WgXcQ' };
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, videoId: 'a/b' }).success).toBe(false);
    expect(schema.safeParse({ ...ok, messageId: 'nope' }).success).toBe(false);
    expect(VideoWatched.safeParse({ messageId: MESSAGE_ID, videoId: 'dQw4w9WgXcQ' }).success).toBe(
      true,
    );
  });
});

describe('Message with videos', () => {
  const base = {
    id: MESSAGE_ID,
    sessionId: SESSION_ID,
    seq: 2,
    author: 'partner',
    content: 'Would you like to watch a short video about pho?',
    state: 'complete',
    createdAt: '2026-12-16T10:00:00.000Z',
  };

  it('defaults to no videos and no offer (older messages stay valid)', () => {
    const parsed = Message.parse(base);
    expect(parsed.videos).toEqual([]);
    expect(parsed.videoOffer).toBeNull();
  });

  it('carries the offer topic and up to three cards', () => {
    const parsed = Message.parse({ ...base, videoOffer: 'how pho is made', videos: [card(0)] });
    expect(parsed.videoOffer).toBe('how pho is made');
    expect(parsed.videos).toHaveLength(1);
    expect(
      Message.safeParse({ ...base, videos: [card(0), card(1), card(2), card(3)] }).success,
    ).toBe(false);
    expect(Message.safeParse({ ...base, videoOffer: '' }).success).toBe(false);
  });
});

describe('error codes', () => {
  it('lists the three media-svc codes and the follow-up code', () => {
    expect(Object.values(VIDEO_ERROR_CODES).sort()).toEqual([
      'VIDEO_LIMIT',
      'VIDEO_QUOTA_EXHAUSTED',
      'VIDEO_UNAVAILABLE',
    ]);
  });
});
