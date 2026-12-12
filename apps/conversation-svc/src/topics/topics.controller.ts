import { CreateTopicDraftRequest, CreateTopicRequest, TopicListQuery } from '@echo-lingo/contracts';
import type { Topic, TopicDraft, TopicPage } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Get, Header, HttpCode, Param, Post, Query } from '@nestjs/common';

import { ZodBodyPipe } from '../common/zod-body.pipe';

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

  /** 200 signed TopicDraft (nothing saved); 422 refused, 429 daily limit, 503 unavailable. */
  @Post('drafts')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  generateDraft(
    @CurrentUserId() userId: string,
    @Body(new ZodBodyPipe(CreateTopicDraftRequest)) body: CreateTopicDraftRequest,
  ): Promise<TopicDraft> {
    return this.topics.generateDraft(userId, body);
  }

  /** 201 saved own Topic; 422 if edited text is refused. */
  @Post()
  @Header('cache-control', 'no-store')
  create(
    @CurrentUserId() userId: string,
    @Body(new ZodBodyPipe(CreateTopicRequest)) body: CreateTopicRequest,
  ): Promise<Topic> {
    return this.topics.createOwn(userId, body);
  }

  /** 200 Topic (library, or the caller's own); 404 otherwise. */
  @Get(':id')
  @Header('cache-control', 'no-store')
  get(@CurrentUserId() userId: string, @Param('id') id: string): Promise<Topic> {
    return this.topics.get(userId, id);
  }
}
