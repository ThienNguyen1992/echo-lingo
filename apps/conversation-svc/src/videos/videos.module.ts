import { Module } from '@nestjs/common';

import { HttpVideoFinder } from './http-video.finder';
import { VideoFinder } from './video-finder';

/** The way to media-svc (feature 006); the tools of the conversation use `VideoFinder`. */
@Module({
  providers: [{ provide: VideoFinder, useClass: HttpVideoFinder }],
  exports: [VideoFinder],
})
export class VideosModule {}
