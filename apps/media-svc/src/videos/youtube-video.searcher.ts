import { VIDEO_LIMITS, VideoCandidate } from '@echo-lingo/contracts';
import type { HttpClient } from '@echo-lingo/nest-common';

import { VideoQuotaExhausted, VideoSearcher, VideoUnavailable } from './video-searcher';
import type { VideoSearchContext, VideoSearchOutcome } from './video-searcher';

const API = 'https://www.googleapis.com/youtube/v3';
/** Candidates asked from `search.list`; the choice for the level is made after the cache. */
const MAX_RESULTS = 10;
/** Reasons at the video service that mean the allowance is used up (not a fault of ours). */
const QUOTA_REASONS = new Set([
  'quotaExceeded',
  'dailyLimitExceeded',
  'rateLimitExceeded',
  'userRateLimitExceeded',
]);

export interface YoutubeOptions {
  apiKey: string;
  /** Deadline of each of the two calls, in ms. */
  timeoutMs: number;
}

interface SearchListResponse {
  items?: Array<{ id?: { videoId?: unknown } }>;
}

interface VideoItem {
  id?: unknown;
  snippet?: {
    title?: unknown;
    channelTitle?: unknown;
    description?: unknown;
    defaultLanguage?: unknown;
    defaultAudioLanguage?: unknown;
    thumbnails?: Record<string, { url?: unknown } | undefined>;
  };
  contentDetails?: {
    duration?: unknown;
    caption?: unknown;
    contentRating?: { ytRating?: unknown };
  };
  status?: { embeddable?: unknown; privacyStatus?: unknown };
}
interface VideosListResponse {
  items?: VideoItem[];
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): `VideoSearcher` on the
 * YouTube Data API v3 (research R5). One search is two calls: `search.list` (100 units; embeddable,
 * strict safe-search, English first) and `videos.list` (1 unit) which gives the length, the
 * captions flag and whether the video may be embedded. Only the topic words and the key leave
 * the system; the address (it holds the key) is never logged or put in an error.
 */
export class YoutubeVideoSearcher extends VideoSearcher {
  constructor(
    private readonly http: HttpClient,
    private readonly options: YoutubeOptions,
  ) {
    super();
  }

  async search(topic: string, context: VideoSearchContext): Promise<VideoSearchOutcome> {
    const found = await this.get<SearchListResponse>(
      'search',
      {
        part: 'snippet',
        type: 'video',
        q: topic,
        maxResults: String(MAX_RESULTS),
        videoEmbeddable: 'true',
        safeSearch: 'strict',
        relevanceLanguage: 'en',
      },
      context.signal,
    );
    const ids = (found.items ?? [])
      .map((item) => item.id?.videoId)
      .filter((id): id is string => typeof id === 'string');
    if (ids.length === 0) return { candidates: [], source: 'api' };

    const details = await this.get<VideosListResponse>(
      'videos',
      {
        part: 'snippet,contentDetails,status',
        id: ids.join(','),
      },
      context.signal,
    );
    const byId = new Map((details.items ?? []).map((item) => [String(item.id), item]));
    const candidates = ids.flatMap((id) => {
      const candidate = toCandidate(byId.get(id));
      return candidate ? [candidate] : [];
    });
    return { candidates, source: 'api' };
  }

  private async get<T>(
    path: 'search' | 'videos',
    params: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<T> {
    const url = new URL(`${API}/${path}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    url.searchParams.set('key', this.options.apiKey);
    let response: Response;
    try {
      // `retry: false`: a repeated call would cost the units again.
      response = await this.http.send({
        method: 'GET',
        url,
        signal,
        timeoutMs: this.options.timeoutMs,
        retry: false,
      });
    } catch {
      throw new VideoUnavailable('the video service did not answer');
    }
    if (response.ok) {
      try {
        return (await response.json()) as T;
      } catch {
        throw new VideoUnavailable('the video service sent an unreadable answer');
      }
    }
    if (await isQuotaError(response)) throw new VideoQuotaExhausted();
    throw new VideoUnavailable(`the video service answered ${response.status}`);
  }
}

async function isQuotaError(response: Response): Promise<boolean> {
  if (response.status !== 403 && response.status !== 429) return false;
  try {
    const body = (await response.json()) as { error?: { errors?: Array<{ reason?: unknown }> } };
    return (body.error?.errors ?? []).some((entry) => QUOTA_REASONS.has(String(entry.reason)));
  } catch {
    return false;
  }
}

/** ISO 8601 duration of a video (`PT7M12S`) in seconds; 0 for a live stream (`P0D`) or garbage. */
export function parseDuration(text: unknown): number {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(text));
  if (!match) return 0;
  const [, days, hours, minutes, seconds] = match.map((part) => Number(part ?? 0));
  return (days ?? 0) * 86_400 + (hours ?? 0) * 3600 + (minutes ?? 0) * 60 + (seconds ?? 0);
}

/** Text of the service for the page: no control characters, one space between words, cut to `max`. */
function clean(value: unknown, max: number): string {
  const printable = [...String(value ?? '')]
    .map((char) => (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? ' ' : char))
    .join('');
  return printable.replaceAll(/\s+/g, ' ').trim().slice(0, max);
}

const isAgeRestricted = (item: VideoItem): boolean =>
  item.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted';

/** Public, embeddable, for all ages, and English or unlabelled (FR-009). */
function isAllowed(item: VideoItem): boolean {
  if (item.status?.embeddable !== true) return false;
  if (isAgeRestricted(item)) return false;
  if (item.status.privacyStatus !== undefined && item.status.privacyStatus !== 'public')
    return false;
  const language = item.snippet?.defaultAudioLanguage ?? item.snippet?.defaultLanguage;
  return typeof language !== 'string' || language.toLowerCase().startsWith('en');
}

/** A video may be shown only when it is allowed and lasts 1 s to 20 min; invalid data is dropped. */
function toCandidate(item: VideoItem | undefined): VideoCandidate | null {
  if (!item?.snippet || typeof item.id !== 'string' || !isAllowed(item)) return null;
  const durationSec = parseDuration(item.contentDetails?.duration);
  if (durationSec < 1 || durationSec > VIDEO_LIMITS.MAX_DURATION_SEC) return null;
  const parsed = VideoCandidate.safeParse({
    videoId: item.id,
    title: clean(item.snippet.title, VIDEO_LIMITS.TITLE_MAX),
    channel: clean(item.snippet.channelTitle, VIDEO_LIMITS.CHANNEL_MAX),
    durationSec,
    thumbnailUrl: thumbnailOf(item),
    hasCaptions: item.contentDetails?.caption === 'true',
    description: clean(item.snippet.description, VIDEO_LIMITS.DESCRIPTION_MAX),
  });
  return parsed.success ? parsed.data : null;
}

/** The picture YouTube gave when it is on its image server, else the standard address of the video. */
function thumbnailOf(item: VideoItem): string {
  const thumbs = item.snippet?.thumbnails ?? {};
  for (const name of ['high', 'medium', 'default']) {
    const url = thumbs[name]?.url;
    if (typeof url === 'string' && url.startsWith('https://i.ytimg.com/')) return url;
  }
  return `https://i.ytimg.com/vi/${String(item.id)}/hqdefault.jpg`;
}
