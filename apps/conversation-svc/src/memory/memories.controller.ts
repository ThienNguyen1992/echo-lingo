import type { MemoryList } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Delete, Get, Header, HttpCode, Param } from '@nestjs/common';

import { MemoriesService } from './memories.service';

/** `/api/memories` through the gateway; the learner id comes from `x-user-id`. */
@Controller('memories')
export class MemoriesController {
  constructor(private readonly memories: MemoriesService) {}

  /** 200 `MemoryList`, newest first. */
  @Get()
  @Header('cache-control', 'no-store')
  list(@CurrentUserId() userId: string): Promise<MemoryList> {
    return this.memories.list(userId);
  }

  /** 204; 404 when the learner has no such memory. */
  @Delete(':id')
  @HttpCode(204)
  delete(@CurrentUserId() userId: string, @Param('id') id: string): Promise<void> {
    return this.memories.delete(userId, id);
  }
}
