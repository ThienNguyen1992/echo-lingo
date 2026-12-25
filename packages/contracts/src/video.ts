import { z } from 'zod';

import { Uuid } from './common.js';

// Feature 006 (specs/006-youtube-suggestion/data-model.md, contracts/rest-and-events.md): the video
// cards shown in the conversation, the answer of media-svc's search and the limits they obey.

/** Limits shared by media-svc, conversation-svc and the page (data-model.md `message_videos`). */
export const VIDEO_LIMITS = {
  /** FR-007: one to three cards per agreement. */
  MAX_CARDS: 3,
  /** FR-009: videos longer than 20 minutes are never shown. */
  MAX_DURATION_SEC: 1200,
  /** `messages.video_offer_topic`: trimmed, never empty. */
  TOPIC_MAX: 120,
  TITLE_MAX: 200,
  CHANNEL_MAX: 120,
  DESCRIPTION_MAX: 300,
} as const;

/** A YouTube video id ends up in a player address, so only its own alphabet is accepted. */
export const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{1,32}$/;
export const VideoId = z.string().regex(YOUTUBE_VIDEO_ID);

/** Pictures come from YouTube's image server only (data-model.md `message_videos.thumbnail_url`). */
const ThumbnailUrl = z.url({ protocol: /^https$/, hostname: /^i\.ytimg\.com$/ }).max(300);

/** The topic of an offer or a search: trimmed, 1–120 characters. */
export const VideoTopic = z.string().trim().min(1).max(VIDEO_LIMITS.TOPIC_MAX);
export type VideoTopic = z.infer<typeof VideoTopic>;

/** A video as media-svc returns it (already filtered and chosen for the learner's level). */
export const VideoCandidate = z.object({
  videoId: VideoId,
  title: z.string().min(1).max(VIDEO_LIMITS.TITLE_MAX),
  channel: z.string().max(VIDEO_LIMITS.CHANNEL_MAX),
  durationSec: z.int().min(1).max(VIDEO_LIMITS.MAX_DURATION_SEC),
  thumbnailUrl: ThumbnailUrl,
  hasCaptions: z.boolean(),
  /** Used only for the follow-up question (R7); never sent to the page. */
  description: z.string().max(VIDEO_LIMITS.DESCRIPTION_MAX),
});
export type VideoCandidate = z.infer<typeof VideoCandidate>;

/** `GET /videos/search` answer: `none` means it searched and nothing passed the rules. */
export const VideoSearchResult = z.object({
  status: z.enum(['ok', 'none']),
  source: z.enum(['cache', 'api']),
  videos: z.array(VideoCandidate).max(VIDEO_LIMITS.MAX_CARDS),
});
export type VideoSearchResult = z.infer<typeof VideoSearchResult>;

/** `GET /videos/usage` answer: the day's figures for the demo and the report (FR-016). */
export const VideoUsage = z.object({
  day: z.iso.date(),
  searches: z.int().min(0),
  units: z.int().min(0),
  cacheHits: z.int().min(0),
});
export type VideoUsage = z.infer<typeof VideoUsage>;

/** Error codes of media-svc's video routes (rest-and-events.md §1). */
export const VIDEO_ERROR_CODES = {
  VIDEO_LIMIT: 'VIDEO_LIMIT',
  VIDEO_QUOTA_EXHAUSTED: 'VIDEO_QUOTA_EXHAUSTED',
  VIDEO_UNAVAILABLE: 'VIDEO_UNAVAILABLE',
} as const;
export type VideoErrorCode = (typeof VIDEO_ERROR_CODES)[keyof typeof VIDEO_ERROR_CODES];

/** A card under a partner message (data-model.md `message_videos`, without the description). */
export const VideoCard = VideoCandidate.omit({ description: true }).extend({
  id: Uuid,
  /** The follow-up question of this card was already made (FR-019: once). */
  followedUp: z.boolean().default(false),
});
export type VideoCard = z.infer<typeof VideoCard>;

/** Turn stream event `videos` and socket event `reply:videos`: 1–3 cards, once per turn. */
export const VideosEvent = z.object({
  cards: z.array(VideoCard).min(1).max(VIDEO_LIMITS.MAX_CARDS),
});
export type VideosEvent = z.infer<typeof VideosEvent>;

/** The page tells the server a video was watched to its end or marked done (FR-019). */
export const VideoWatched = z.object({
  messageId: Uuid,
  videoId: VideoId,
  /** Speak the follow-up question (the device's voice setting, like `turn:text`); default true. */
  voice: z.boolean().optional(),
});
export type VideoWatched = z.infer<typeof VideoWatched>;
