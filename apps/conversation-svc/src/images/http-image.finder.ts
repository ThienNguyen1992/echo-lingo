import { IMAGE_UPLOAD_MIMES, ImageSearchResult, USER_ID_HEADER } from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { ImageFinder } from './image-finder';
import type { ImageContentOutcome, ImageFindOutcome } from './image-finder';

type FinderConfig = Pick<ConversationConfig, 'MEDIA_SVC_URL' | 'IMAGE_TOOL_TIMEOUT_MS'>;

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): `ImageFinder` on media-svc's
 * `/images/*` routes, through the shared `HttpClient` (request id, deadline). No retry: media-svc
 * already caches, and a repeated search could cost an allowance twice. A slow or failed call is
 * `unavailable` (so is "both services out of allowance"); the log holds the kind of answer only,
 * never the subject, an address or the learner (FR-035).
 */
@Injectable()
export class HttpImageFinder extends ImageFinder {
  private readonly logger = new Logger(HttpImageFinder.name);

  constructor(
    @Inject(HTTP_CLIENT) private readonly http: HttpClient,
    @Inject(APP_CONFIG) private readonly config: FinderConfig,
  ) {
    super();
  }

  async find(subject: string, userId: string, signal?: AbortSignal): Promise<ImageFindOutcome> {
    const url = new URL('/images/search', this.config.MEDIA_SVC_URL);
    url.searchParams.set('q', subject);
    let response: Response;
    try {
      response = await this.http.send({
        method: 'GET',
        url,
        headers: { [USER_ID_HEADER]: userId },
        signal,
        timeoutMs: this.config.IMAGE_TOOL_TIMEOUT_MS,
        retry: false,
      });
    } catch {
      this.logger.warn('media-svc did not answer a photo search');
      return { status: 'unavailable' };
    }
    if (response.status === 429) return { status: 'limit' };
    if (!response.ok) {
      this.logger.warn(`media-svc answered ${response.status} to a photo search`);
      return { status: 'unavailable' };
    }
    try {
      const result = ImageSearchResult.parse(await response.json());
      return result.status === 'ok' && result.images.length > 0
        ? { status: 'ok', images: result.images }
        : { status: 'none' };
    } catch {
      this.logger.warn('media-svc sent an unreadable photo search answer');
      return { status: 'unavailable' };
    }
  }

  async content(address: string, signal?: AbortSignal): Promise<ImageContentOutcome> {
    const url = new URL('/images/content', this.config.MEDIA_SVC_URL);
    url.searchParams.set('url', address);
    try {
      const response = await this.http.send({
        method: 'GET',
        url,
        signal,
        timeoutMs: this.config.IMAGE_TOOL_TIMEOUT_MS,
        retry: false,
      });
      if (response.status === 404) return { status: 'gone' };
      const mime = (response.headers.get('content-type') ?? '').split(';')[0]?.trim();
      const type = IMAGE_UPLOAD_MIMES.find((candidate) => candidate === mime);
      if (!response.ok || !type) {
        await response.body?.cancel().catch(() => undefined);
        this.logger.warn(`media-svc answered ${response.status} to a photo fetch`);
        return { status: 'unavailable' };
      }
      return { status: 'ok', mime: type, data: new Uint8Array(await response.arrayBuffer()) };
    } catch {
      this.logger.warn('media-svc did not give a photo');
      return { status: 'unavailable' };
    }
  }

  async report(reportUrl: string): Promise<void> {
    try {
      const response = await this.http.send({
        method: 'POST',
        url: new URL('/images/report', this.config.MEDIA_SVC_URL),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reportUrl }),
        timeoutMs: this.config.IMAGE_TOOL_TIMEOUT_MS,
        retry: false,
      });
      await response.body?.cancel().catch(() => undefined);
      if (!response.ok) this.logger.warn(`media-svc answered ${response.status} to a photo report`);
    } catch {
      this.logger.warn('media-svc did not answer a photo report');
    }
  }
}
