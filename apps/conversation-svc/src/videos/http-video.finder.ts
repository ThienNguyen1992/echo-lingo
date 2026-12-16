import { USER_ID_HEADER, VideoSearchResult } from '@echo-lingo/contracts';
import type { CefrLevel } from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { VideoFinder } from './video-finder';
import type { VideoFindOutcome } from './video-finder';

type FinderConfig = Pick<ConversationConfig, 'MEDIA_SVC_URL' | 'VIDEO_TOOL_TIMEOUT_MS'>;

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): `VideoFinder` on media-svc's
 * `GET /videos/search`, through the shared `HttpClient` (request id, deadline). No retry: media-svc
 * already caches, and a repeated search could cost the allowance twice. A slow or failed call
 * is `unavailable`; the log holds the kind of answer only, never the topic (FR-029).
 */
@Injectable()
export class HttpVideoFinder extends VideoFinder {
  private readonly logger = new Logger(HttpVideoFinder.name);

  constructor(
    @Inject(HTTP_CLIENT) private readonly http: HttpClient,
    @Inject(APP_CONFIG) private readonly config: FinderConfig,
  ) {
    super();
  }

  async find(
    topic: string,
    level: CefrLevel,
    userId: string,
    signal?: AbortSignal,
  ): Promise<VideoFindOutcome> {
    const url = new URL('/videos/search', this.config.MEDIA_SVC_URL);
    url.searchParams.set('q', topic);
    url.searchParams.set('level', level);
    let response: Response;
    try {
      response = await this.http.send({
        method: 'GET',
        url,
        headers: { [USER_ID_HEADER]: userId },
        signal,
        timeoutMs: this.config.VIDEO_TOOL_TIMEOUT_MS,
        retry: false,
      });
    } catch {
      this.logger.warn('media-svc did not answer a video search');
      return { status: 'unavailable' };
    }
    if (response.status === 429) return { status: 'limit' };
    if (!response.ok) {
      this.logger.warn(`media-svc answered ${response.status} to a video search`);
      return { status: 'unavailable' };
    }
    try {
      const result = VideoSearchResult.parse(await response.json());
      return result.status === 'ok' && result.videos.length > 0
        ? { status: 'ok', videos: result.videos }
        : { status: 'none' };
    } catch {
      this.logger.warn('media-svc sent an unreadable video search answer');
      return { status: 'unavailable' };
    }
  }
}
