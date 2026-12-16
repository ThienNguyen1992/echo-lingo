import { ERROR_CODES, VIDEO_ERROR_CODES } from '@echo-lingo/contracts';
import type { CefrLevel, VideoSearchResult, VideoUsage } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { normaliseTopic } from './normalise-topic';
import { SearchBudget } from './search-budget';
import { selectForLevel } from './select-for-level';
import {
  VideoLimitReached,
  VideoQuotaExhausted,
  VideoSearcher,
  VideoUnavailable,
} from './video-searcher';

/**
 * Facade pattern (https://refactoring.guru/design-patterns/facade): what the two routes need from
 * the search chain (cache → deadline and breaker → budget → YouTube) in one place: find the
 * candidates of the topic, choose up to three for the learner's level, and turn the three
 * kinds of failure into the codes of contracts/rest-and-events.md §1. The log holds the kind of
 * failure and the source, never the topic or the learner (FR-029).
 */
@Injectable()
export class VideosService {
  private readonly logger = new Logger(VideosService.name);

  constructor(
    @Inject(VideoSearcher) private readonly searcher: VideoSearcher,
    private readonly budget: SearchBudget,
  ) {}

  async search(userId: string, topic: string, level: CefrLevel): Promise<VideoSearchResult> {
    if (normaliseTopic(topic) === '') {
      throw new ApiException(400, ERROR_CODES.VALIDATION_FAILED, 'The topic needs some words');
    }
    try {
      const { candidates, source } = await this.searcher.search(topic, { userId });
      const videos = selectForLevel(candidates, level);
      this.logger.log(
        `video search: source=${source} found=${candidates.length} shown=${videos.length}`,
      );
      return { status: videos.length > 0 ? 'ok' : 'none', source, videos };
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  usage(): Promise<VideoUsage> {
    return this.budget.usage();
  }

  private toApiError(error: unknown): ApiException {
    if (error instanceof VideoLimitReached) {
      this.logger.warn('video search refused: learner limit');
      return new ApiException(
        429,
        VIDEO_ERROR_CODES.VIDEO_LIMIT,
        'You have asked for many videos, try again later',
        {
          retryAfterSec: error.retryAfterSec,
        },
      );
    }
    if (error instanceof VideoQuotaExhausted) {
      this.logger.warn('video search refused: daily allowance used up');
      return new ApiException(
        503,
        VIDEO_ERROR_CODES.VIDEO_QUOTA_EXHAUSTED,
        'Video search is resting for today',
      );
    }
    this.logger.warn(
      `video search failed: ${error instanceof VideoUnavailable ? 'unavailable' : 'unexpected'}`,
    );
    return new ApiException(
      503,
      VIDEO_ERROR_CODES.VIDEO_UNAVAILABLE,
      'Video search is not available now',
    );
  }
}
