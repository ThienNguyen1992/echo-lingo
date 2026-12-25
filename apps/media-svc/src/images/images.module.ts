import type { ImageProvider } from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Logger, Module } from '@nestjs/common';

import type { MediaConfig } from '../config/env.schema';
import { MEDIA_STORE, MediaStore } from '../store/media-store';
import { StoreModule } from '../store/store.module';

import { BudgetedImageSearcher } from './budgeted-image.searcher';
import { CachedImageSearcher } from './cached-image.searcher';
import { FakeImageFetcher } from './fake-image.fetcher';
import { FakeImageSearcher } from './fake-image.searcher';
import { FallbackImageSearcher } from './fallback-image.searcher';
import { HttpImageFetcher } from './http-image.fetcher';
import { ImageBudget } from './image-budget';
import { ImageFetcher } from './image-fetcher';
import { ImageSearcher } from './image-searcher';
import { ImageUseReporter, NoopImageUseReporter } from './image-use-reporter';
import { ImagesController } from './images.controller';
import { ImagesService } from './images.service';
import { LearnerLimitedImageSearcher } from './learner-limited-image.searcher';
import { PexelsImageSearcher } from './pexels-image.searcher';
import { ResilientImageSearcher } from './resilient-image.searcher';
import { UnsplashImageSearcher } from './unsplash-image.searcher';
import { UnsplashUseReporter } from './unsplash-use.reporter';

/** DI token of the services that really find photos, in the order they are asked; tests replace it. */
export const BASE_IMAGE_SEARCHERS = Symbol('BASE_IMAGE_SEARCHERS');

export interface BaseImageSearcher {
  provider: ImageProvider;
  searcher: ImageSearcher;
}

/** Fakes for a local or CI run; `FAKE_IMAGE_FAIL_FIRST=1` makes the first fail so the second answers. */
function fakeSearchers(failFirst: boolean): BaseImageSearcher[] {
  return [
    {
      provider: 'unsplash',
      searcher: new FakeImageSearcher({ provider: 'unsplash', failing: failFirst }),
    },
    { provider: 'pexels', searcher: new FakeImageSearcher({ provider: 'pexels' }) },
  ];
}

/**
 * Wires the chain of research R3: cache → learner's hour → fallback → for each service (deadline
 * and breaker → service hour → adapter). A service whose key is not set is left out; with no key
 * at all the fakes answer and one warning says so, so a local or CI run never spends an allowance.
 */
@Module({
  imports: [StoreModule],
  controllers: [ImagesController],
  providers: [
    {
      provide: ImageBudget,
      inject: [MEDIA_STORE, APP_CONFIG],
      useFactory: (store: MediaStore, config: MediaConfig) =>
        new ImageBudget(store, {
          perLearnerPerHour: config.IMAGE_SEARCHES_PER_LEARNER_PER_HOUR,
          providerHourlyLimit: {
            unsplash: config.UNSPLASH_HOURLY_LIMIT,
            pexels: config.PEXELS_HOURLY_LIMIT,
          },
        }),
    },
    {
      provide: BASE_IMAGE_SEARCHERS,
      inject: [APP_CONFIG, HTTP_CLIENT],
      useFactory: (config: MediaConfig, http: HttpClient): BaseImageSearcher[] => {
        const real: BaseImageSearcher[] = [];
        const timeoutMs = config.IMAGE_SEARCH_TIMEOUT_MS;
        if (config.UNSPLASH_ACCESS_KEY) {
          real.push({
            provider: 'unsplash',
            searcher: new UnsplashImageSearcher(http, {
              accessKey: config.UNSPLASH_ACCESS_KEY,
              timeoutMs,
            }),
          });
        }
        if (config.PEXELS_API_KEY) {
          real.push({
            provider: 'pexels',
            searcher: new PexelsImageSearcher(http, { apiKey: config.PEXELS_API_KEY, timeoutMs }),
          });
        }
        if (real.length > 0) return real;
        new Logger('ImagesModule').warn(
          'UNSPLASH_ACCESS_KEY and PEXELS_API_KEY are not set: using the fake photo searchers',
        );
        return fakeSearchers(config.FAKE_IMAGE_FAIL_FIRST === '1');
      },
    },
    {
      provide: ImageSearcher,
      inject: [BASE_IMAGE_SEARCHERS, ImageBudget, MEDIA_STORE, APP_CONFIG],
      useFactory: (
        bases: BaseImageSearcher[],
        budget: ImageBudget,
        store: MediaStore,
        config: MediaConfig,
      ) => {
        const timeoutMs = config.IMAGE_SEARCH_TIMEOUT_MS;
        const chain = bases.map(
          ({ provider, searcher }) =>
            new ResilientImageSearcher(
              new BudgetedImageSearcher(searcher, budget, provider),
              { timeoutMs },
              `${provider} search`,
            ),
        );
        return new CachedImageSearcher(
          new LearnerLimitedImageSearcher(
            new FallbackImageSearcher(chain, { totalTimeoutMs: timeoutMs * 2 }),
            budget,
          ),
          store,
          budget,
          config.IMAGE_CACHE_TTL_SEC,
        );
      },
    },
    {
      provide: ImageFetcher,
      inject: [BASE_IMAGE_SEARCHERS],
      useFactory: (bases: BaseImageSearcher[]): ImageFetcher =>
        bases.some(({ searcher }) => searcher instanceof FakeImageSearcher)
          ? new FakeImageFetcher()
          : new HttpImageFetcher(),
    },
    {
      provide: ImageUseReporter,
      inject: [APP_CONFIG, HTTP_CLIENT],
      useFactory: (config: MediaConfig, http: HttpClient): ImageUseReporter =>
        config.UNSPLASH_ACCESS_KEY
          ? new UnsplashUseReporter(http, {
              accessKey: config.UNSPLASH_ACCESS_KEY,
              timeoutMs: config.IMAGE_SEARCH_TIMEOUT_MS,
            })
          : new NoopImageUseReporter(),
    },
    ImagesService,
  ],
})
export class ImagesModule {}
