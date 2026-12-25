import { Module } from '@nestjs/common';

import { McModule } from '../mc/mc.module';

import { FactExtractor } from './fact-extractor';
import { HttpTextEmbedder } from './http-text-embedder';
import { MemoriesController } from './memories.controller';
import { MemoriesService } from './memories.service';
import { MemoryWorker } from './memory.worker';
import { TextEmbedder } from './text-embedder';

/** Feature 016: what the partner remembers. The repository port is bound in PersistenceModule. */
@Module({
  imports: [McModule],
  controllers: [MemoriesController],
  providers: [
    MemoriesService,
    FactExtractor,
    MemoryWorker,
    { provide: TextEmbedder, useClass: HttpTextEmbedder },
  ],
  exports: [TextEmbedder],
})
export class MemoryModule {}
