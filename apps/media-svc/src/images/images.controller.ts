import { ImageSubject } from '@echo-lingo/contracts';
import type { ImageSearchResult, ImageUsage } from '@echo-lingo/contracts';
import { ApiException, CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Get, Header, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';

import { ImagesService } from './images.service';

const SearchQuery = z.object({ q: ImageSubject });
const ContentQuery = z.object({ url: z.string().min(1).max(600) });
const ReportBody = z.object({ reportUrl: z.string().min(1).max(300) });

/**
 * Internal routes (the gateway does not forward `/images/*`, so a browser cannot spend the
 * allowance or make the system fetch an address). The learner id comes from `x-user-id`, set by
 * conversation-svc (contracts/rest-and-events.md §1).
 */
@Controller('images')
export class ImagesController {
  constructor(private readonly images: ImagesService) {}

  /** 200 `ImageSearchResult`; 400 bad query; 429 `IMAGE_LIMIT`; 503 `IMAGE_QUOTA_EXHAUSTED` / `IMAGE_UNAVAILABLE`. */
  @Get('search')
  @Header('cache-control', 'no-store')
  async search(
    @CurrentUserId() userId: string,
    @Query() query: Record<string, unknown>,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ImageSearchResult> {
    const { q } = SearchQuery.parse({ q: first(query.q) });
    try {
      return await this.images.search(userId, q);
    } catch (error) {
      const retryAfter = (error as ApiException).details?.retryAfterSec;
      if (typeof retryAfter === 'number') response.setHeader('retry-after', String(retryAfter));
      throw error;
    }
  }

  /** The bytes of a stock photo for the model; 400 address not allowed; 404 `IMAGE_GONE`; 413 / 502 `IMAGE_UNAVAILABLE`. */
  @Get('content')
  @Header('cache-control', 'no-store')
  async content(@Query() query: Record<string, unknown>, @Res() response: Response): Promise<void> {
    const { url } = ContentQuery.parse({ url: first(query.url) });
    const image = await this.images.content(url);
    response.status(200).type(image.mime).send(Buffer.from(image.data));
  }

  /** 204; 400 when the address is not Unsplash's `/photos/<id>/download`. */
  @Post('report')
  @HttpCode(204)
  report(@Body() body: unknown): void {
    this.images.report(ReportBody.parse(body).reportUrl);
  }

  /** Today's figures for the demo and the report (FR-031). */
  @Get('usage')
  @Header('cache-control', 'no-store')
  usage(): Promise<ImageUsage> {
    return this.images.usage();
  }
}

/** A query value given twice counts as missing. */
function first(value: unknown): unknown {
  return Array.isArray(value) ? undefined : value;
}
