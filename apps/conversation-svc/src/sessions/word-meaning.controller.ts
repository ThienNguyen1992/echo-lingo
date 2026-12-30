import { ReportWord, WordMeaningRequest } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Header, HttpCode, Param, Post } from '@nestjs/common';

import { ZodBodyPipe } from '../common/zod-body.pipe';

import { WordMeaningService } from './word-meaning.service';

/** A word tapped in a partner message, also in a conversation opened from History. */
@Controller('sessions/:id')
export class WordMeaningController {
  constructor(private readonly words: WordMeaningService) {}

  /** 200 `ReportWord`; 404 when the word is not in a partner message of theirs, 503 without the model. */
  @Post('messages/:messageId/word-meaning')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  meaning(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body(new ZodBodyPipe(WordMeaningRequest)) body: WordMeaningRequest,
  ): Promise<ReportWord> {
    return this.words.meaning(userId, id, messageId, body);
  }

  /** 204; the same word again is still one card. 404 when the session is not theirs. */
  @Post('saved-words')
  @HttpCode(204)
  @Header('cache-control', 'no-store')
  async save(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(ReportWord)) body: ReportWord,
  ): Promise<void> {
    await this.words.save(userId, id, body);
  }
}
