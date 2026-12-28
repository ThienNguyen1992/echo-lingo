import { CreateTopicDraftRequest, CreateTopicRequest, TopicListQuery } from '@echo-lingo/contracts';
import type {
  DocumentTopicDraft,
  LearningPath,
  Topic,
  TopicDraft,
  TopicPage,
} from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';

import { ZodBodyPipe } from '../common/zod-body.pipe';
import { DocumentUploadInterceptor } from '../documents/document-upload.interceptor';

import type { UploadedDocumentInput } from './topics.service';
import { TopicsService } from './topics.service';

const PageQuery = TopicListQuery.pick({ page: true });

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

  /** 200 TopicPage of the learner's own topics, newest first (declared before `:id`). */
  @Get('mine')
  @Header('cache-control', 'no-store')
  listMine(
    @CurrentUserId() userId: string,
    @Query() query: Record<string, unknown>,
  ): Promise<TopicPage> {
    return this.topics.listOwn(userId, PageQuery.parse(query).page);
  }

  /** 200 LearningPath: the next topics for the learner's goals (declared before `:id`). */
  @Get('path')
  @Header('cache-control', 'no-store')
  path(@CurrentUserId() userId: string): Promise<LearningPath> {
    return this.topics.path(userId);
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

  /**
   * 200 signed DocumentTopicDraft from an attached PDF/DOCX/TXT (declared before `:id`).
   * Errors: 400 validation/missing, 413 too large, 415 unsupported, 422 unreadable/personal/refused, 429 limit.
   */
  @Post('drafts/from-document')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  @UseInterceptors(DocumentUploadInterceptor)
  generateDraftFromDocument(
    @CurrentUserId() userId: string,
    @Body() body: Record<string, unknown>,
    @UploadedFile() file: UploadedDocumentInput | undefined,
  ): Promise<DocumentTopicDraft> {
    return this.topics.generateDraftFromDocument(userId, body, file);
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

  /** 200 updated own Topic; 404 for library/foreign, 422 if edited text is refused. */
  @Patch(':id')
  @Header('cache-control', 'no-store')
  update(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(CreateTopicRequest)) body: CreateTopicRequest,
  ): Promise<Topic> {
    return this.topics.updateOwn(userId, id, body);
  }

  /** 204 hard-delete of an own topic; 404 for library/foreign. */
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUserId() userId: string, @Param('id') id: string): Promise<void> {
    return this.topics.deleteOwn(userId, id);
  }
}
