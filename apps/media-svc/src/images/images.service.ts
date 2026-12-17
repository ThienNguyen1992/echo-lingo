import { ERROR_CODES, IMAGE_ERROR_CODES, ImageReportUrl } from '@echo-lingo/contracts';
import type { ImageSearchResult, ImageUsage } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { ImageBudget } from './image-budget';
import { ImageFetcher } from './image-fetcher';
import type { FetchedImage } from './image-fetcher';
import {
  ImageGone,
  ImageLimitReached,
  ImageQuotaExhausted,
  ImageSearcher,
  ImageTooLarge,
  ImageUnavailable,
  ImageUrlRejected,
} from './image-searcher';
import { ImageUseReporter } from './image-use-reporter';
import { normaliseSubject } from './normalise-subject';

/**
 * Facade pattern (https://refactoring.guru/design-patterns/facade): what the four routes need from
 * the photo search in one place: find the candidates of a subject, fetch a stock photo for the
 * model, report a photo as used, and turn the kinds of failure into the codes of
 * contracts/rest-and-events.md §1. The log holds the kind of failure and the source, never the
 * subject, an address or the learner (FR-035).
 */
@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);

  constructor(
    @Inject(ImageSearcher) private readonly searcher: ImageSearcher,
    @Inject(ImageFetcher) private readonly fetcher: ImageFetcher,
    @Inject(ImageUseReporter) private readonly reporter: ImageUseReporter,
    private readonly budget: ImageBudget,
  ) {}

  async search(userId: string, subject: string): Promise<ImageSearchResult> {
    if (normaliseSubject(subject) === '') {
      throw new ApiException(400, ERROR_CODES.VALIDATION_FAILED, 'The subject needs some words');
    }
    try {
      const { candidates, source } = await this.searcher.search(subject, { userId });
      this.logger.log(`photo search: source=${source} found=${candidates.length}`);
      return { status: candidates.length > 0 ? 'ok' : 'none', source, images: candidates };
    } catch (error) {
      throw this.searchError(error);
    }
  }

  async content(url: string): Promise<FetchedImage> {
    try {
      return await this.fetcher.fetch(url);
    } catch (error) {
      throw this.contentError(error);
    }
  }

  /** Validates the address now and sends the report in the background; its failure is ignored. */
  report(reportUrl: string): void {
    if (!ImageReportUrl.safeParse(reportUrl).success) {
      throw new ApiException(400, ERROR_CODES.VALIDATION_FAILED, 'Not a photo use address');
    }
    void this.reporter.report(reportUrl);
  }

  usage(): Promise<ImageUsage> {
    return this.budget.usage();
  }

  private searchError(error: unknown): ApiException {
    if (error instanceof ImageLimitReached) {
      this.logger.warn('photo search refused: learner limit');
      return new ApiException(
        429,
        IMAGE_ERROR_CODES.IMAGE_LIMIT,
        'You have asked for many pictures, try again later',
        { retryAfterSec: error.retryAfterSec },
      );
    }
    if (error instanceof ImageQuotaExhausted) {
      this.logger.warn('photo search refused: allowance used up');
      return new ApiException(
        503,
        IMAGE_ERROR_CODES.IMAGE_QUOTA_EXHAUSTED,
        'Picture search is resting for now',
      );
    }
    this.logger.warn(
      `photo search failed: ${error instanceof ImageUnavailable ? 'unavailable' : 'unexpected'}`,
    );
    return new ApiException(
      503,
      IMAGE_ERROR_CODES.IMAGE_UNAVAILABLE,
      'Picture search is not available now',
    );
  }

  private contentError(error: unknown): ApiException {
    if (error instanceof ImageUrlRejected) {
      return new ApiException(400, ERROR_CODES.VALIDATION_FAILED, 'Not an allowed photo address');
    }
    if (error instanceof ImageGone) {
      return new ApiException(404, IMAGE_ERROR_CODES.IMAGE_GONE, 'The photo is no longer there');
    }
    const status = error instanceof ImageTooLarge ? 413 : 502;
    this.logger.warn(`photo fetch failed: ${status === 413 ? 'too large' : 'unavailable'}`);
    return new ApiException(
      status,
      IMAGE_ERROR_CODES.IMAGE_UNAVAILABLE,
      'The photo could not be loaded',
    );
  }
}
