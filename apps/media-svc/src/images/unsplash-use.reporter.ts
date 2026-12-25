import type { HttpClient } from '@echo-lingo/nest-common';
import { Logger } from '@nestjs/common';

import { ImageUseReporter } from './image-use-reporter';

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): sends Unsplash its "photo
 * used" report, a GET to the photo's `download_location` with the key (research R2). Only an
 * address already checked by the service (`api.unsplash.com/photos/<id>/download`) comes here.
 * A failure is logged without the address and ignored.
 */
export class UnsplashUseReporter extends ImageUseReporter {
  private readonly logger = new Logger(UnsplashUseReporter.name);

  constructor(
    private readonly http: HttpClient,
    private readonly options: { accessKey: string; timeoutMs: number },
  ) {
    super();
  }

  async report(reportUrl: string): Promise<void> {
    try {
      const response = await this.http.send({
        method: 'GET',
        url: reportUrl,
        headers: { authorization: `Client-ID ${this.options.accessKey}` },
        timeoutMs: this.options.timeoutMs,
        retry: false,
      });
      await response.body?.cancel().catch(() => undefined);
      if (!response.ok) this.logger.warn(`photo use report answered ${response.status}`);
    } catch {
      this.logger.warn('photo use report failed');
    }
  }
}
