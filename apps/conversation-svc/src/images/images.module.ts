import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { HttpImageFinder } from './http-image.finder';
import { ImageFinder } from './image-finder';
import { InMemoryPictureMemory } from './in-memory-picture.memory';
import { OpeningPictureFinder } from './opening-picture';
import { PictureLoader } from './picture-loader';
import { PictureMemory } from './picture-memory';

/** The way to media-svc for photos and the memory for the pictures of a conversation (feature 007). */
@Module({
  providers: [
    { provide: ImageFinder, useClass: HttpImageFinder },
    PictureLoader,
    OpeningPictureFinder,
    {
      provide: PictureMemory,
      inject: [APP_CONFIG],
      useFactory: (config: ConversationConfig) =>
        new InMemoryPictureMemory({
          ttlSec: config.PICTURE_MEMORY_TTL_SEC,
          maxBytes: config.PICTURE_MEMORY_MAX_BYTES,
        }),
    },
  ],
  exports: [ImageFinder, PictureMemory, PictureLoader, OpeningPictureFinder],
})
export class ImagesModule {}
