import { CefrLevel, VideoTopic } from '@echo-lingo/contracts';
import type { VideoSearchResult, VideoUsage } from '@echo-lingo/contracts';
import { ApiException, CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Header, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';

import { VideosService } from './videos.service';

const SearchQuery = z.object({
  q: VideoTopic,
  level: CefrLevel.default('B1'),
});

/**
 * Internal routes (the gateway does not forward `/videos/*`, so a browser cannot spend the
 * allowance without an offer). The learner id comes from `x-user-id`, set by conversation-svc.
 */
@Controller('videos')
export class VideosController {
  constructor(private readonly videos: VideosService) {}

  /** 200 `VideoSearchResult`; 400 bad query; 429 `VIDEO_LIMIT`; 503 `VIDEO_QUOTA_EXHAUSTED` / `VIDEO_UNAVAILABLE`. */
  @Get('search')
  @Header('cache-control', 'no-store')
  async search(
    @CurrentUserId() userId: string,
    @Query() query: Record<string, unknown>,
    @Res({ passthrough: true }) response: Response,
  ): Promise<VideoSearchResult> {
    const { q, level } = SearchQuery.parse({ q: first(query.q), level: first(query.level) });
    try {
      return await this.videos.search(userId, q, level);
    } catch (error) {
      const retryAfter = (error as ApiException).details?.retryAfterSec;
      if (typeof retryAfter === 'number') response.setHeader('retry-after', String(retryAfter));
      throw error;
    }
  }

  /** Today's figures for the demo and the report (FR-016). */
  @Get('usage')
  @Header('cache-control', 'no-store')
  usage(): Promise<VideoUsage> {
    return this.videos.usage();
  }
}

/** A query value given twice (`?q=a&q=b`) counts as missing. */
function first(value: unknown): unknown {
  return Array.isArray(value) ? undefined : value;
}
