import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Module } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';

import type { MediaConfig } from '../config/env.schema';

import { MEDIA_STORE, MediaStore } from './media-store';
import { RedisMediaStore } from './redis-media.store';

class StoreCloser implements OnModuleDestroy {
  constructor(@Inject(MEDIA_STORE) private readonly store: MediaStore) {}
  async onModuleDestroy(): Promise<void> {
    await this.store.close?.();
  }
}

/** The one Redis store of media-svc, shared by the video and the photo search (tests replace `MEDIA_STORE`). */
@Module({
  providers: [
    StoreCloser,
    {
      provide: MEDIA_STORE,
      inject: [APP_CONFIG],
      useFactory: (config: MediaConfig): MediaStore => new RedisMediaStore(config.REDIS_URL),
    },
  ],
  exports: [MEDIA_STORE],
})
export class StoreModule {}
