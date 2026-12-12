import { TopicListQuery } from '@echo-lingo/contracts';
import type { Topic, TopicPage } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Header, Param, Query } from '@nestjs/common';

import { TopicsService } from './topics.service';

/** `/api/topics/*` through the gateway; the learner id always comes from `x-user-id`. */
@Controller('topics')
export class TopicsController {
  constructor(private readonly topics: TopicsService) {}

  /** 200 TopicPage of library topics; a bad filter or page is 400 VALIDATION_FAILED. */
  @Get()
  @Header('cache-control', 'no-store')
  list(@Query() query: Record<string, unknown>): Promise<TopicPage> {
    return this.topics.listLibrary(TopicListQuery.parse(query));
  }

  /** 200 Topic (library, or the caller's own); 404 otherwise. */
  @Get(':id')
  @Header('cache-control', 'no-store')
  get(@CurrentUserId() userId: string, @Param('id') id: string): Promise<Topic> {
    return this.topics.get(userId, id);
  }
}
