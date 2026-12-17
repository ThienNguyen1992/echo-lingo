import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Logger, Module } from '@nestjs/common';

import type { MediaConfig } from '../config/env.schema';
import { MEDIA_STORE, MediaStore } from '../store/media-store';
import { StoreModule } from '../store/store.module';

import { BudgetedVideoSearcher } from './budgeted-video.searcher';
import { CachedVideoSearcher } from './cached-video.searcher';
import { FakeVideoSearcher } from './fake-video.searcher';
import { ResilientVideoSearcher } from './resilient-video.searcher';
import { SearchBudget } from './search-budget';
import { VideoSearcher } from './video-searcher';
import { VideosController } from './videos.controller';
import { VideosService } from './videos.service';
import { YoutubeVideoSearcher } from './youtube-video.searcher';

/** DI token of the searcher that really finds videos (YouTube, or the fake); tests replace it. */
export const BASE_VIDEO_SEARCHER = Symbol('BASE_VIDEO_SEARCHER');

/**
 * Wires the chain of research R4: cache → deadline and breaker → budget → YouTube. Without a
 * `YOUTUBE_API_KEY` the base is the fake searcher and one warning says so: a local or CI run
 * never spends the allowance.
 */
@Module({
  imports: [StoreModule],
  controllers: [VideosController],
  providers: [
    {
      provide: SearchBudget,
      inject: [MEDIA_STORE, APP_CONFIG],
      useFactory: (store: MediaStore, config: MediaConfig) =>
        new SearchBudget(store, {
          perLearnerPerHour: config.VIDEO_SEARCHES_PER_LEARNER_PER_HOUR,
          dailyUnitLimit: config.VIDEO_DAILY_UNIT_LIMIT,
        }),
    },
    {
      provide: BASE_VIDEO_SEARCHER,
      inject: [APP_CONFIG, HTTP_CLIENT],
      useFactory: (config: MediaConfig, http: HttpClient): VideoSearcher => {
        if (config.YOUTUBE_API_KEY) {
          return new YoutubeVideoSearcher(http, {
            apiKey: config.YOUTUBE_API_KEY,
            timeoutMs: config.VIDEO_SEARCH_TIMEOUT_MS,
          });
        }
        new Logger('VideosModule').warn(
          'YOUTUBE_API_KEY is not set: using the fake video searcher',
        );
        return new FakeVideoSearcher();
      },
    },
    {
      provide: VideoSearcher,
      inject: [BASE_VIDEO_SEARCHER, SearchBudget, MEDIA_STORE, APP_CONFIG],
      useFactory: (
        base: VideoSearcher,
        budget: SearchBudget,
        store: MediaStore,
        config: MediaConfig,
      ) =>
        new CachedVideoSearcher(
          new ResilientVideoSearcher(new BudgetedVideoSearcher(base, budget), {
            timeoutMs: config.VIDEO_SEARCH_TIMEOUT_MS,
          }),
          store,
          budget,
          config.VIDEO_CACHE_TTL_SEC,
        ),
    },
    VideosService,
  ],
})
export class VideosModule {}
