import {
  createEnvelope,
  ERROR_CODES,
  ReportWord,
  ROUTING_KEYS,
  Uuid,
  WordMeaningRequest,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import { quoted } from '../common/quote-data';
import { hasForeignWord, OTHER_SCRIPT } from '../common/vietnamese';
import { dictionaryEntries } from '../dictionary/en-vi-dictionary';
import { LLM_ERROR_MESSAGES, llmErrorCode } from '../llm/llm-error-code';
import { StructuredLlm } from '../llm/structured-llm';
import { MessageRepository } from '../persistence/message.repository';
import { EventOutbox } from '../persistence/outbox.repository';
import { PromptBundle } from '../prompts/prompt-bundle';
import { wordItem } from '../reports/review-items';

import { SessionsService } from './sessions.service';

/** Under the gateway's 10 s proxy timeout, so the learner gets our error rather than a 504. */
const LOOKUP_BUDGET_MS = 8_000;
/**
 * A small model knows a word better in English than in Vietnamese, so it explains it in English first and then
 * finds that meaning in the dictionary (docs/metrics.md). Both fields only help it and are not sent on.
 */
const answerWith = (entries: number) =>
  z.object({
    phrase: ReportWord.shape.phrase,
    meaningEn: z.string(),
    example: ReportWord.shape.example,
    entry: z.literal(Array.from({ length: entries + 1 }, (_, index) => index)),
    meaningVi: ReportWord.shape.meaningVi,
  });

const Meaning = ReportWord.refine(({ meaningVi }) => !OTHER_SCRIPT.test(meaningVi));

/** What a word the learner tapped in a partner message means there, and keeping it for review. */
@Injectable()
export class WordMeaningService {
  private readonly logger = new Logger(WordMeaningService.name);

  constructor(
    private readonly sessions: SessionsService,
    private readonly messages: MessageRepository,
    private readonly llm: StructuredLlm,
    private readonly bundle: PromptBundle,
    private readonly outbox: EventOutbox,
  ) {}

  // shortcut: a word used twice with two meanings in one message gets one answer, send its position when that matters.
  async meaning(
    userId: string,
    sessionId: string,
    messageId: string,
    { word }: WordMeaningRequest,
  ): Promise<ReportWord> {
    const session = await this.sessions.requireOwned(userId, sessionId);
    const message = Uuid.safeParse(messageId).success
      ? await this.messages.findInSession(session.id, messageId)
      : null;
    // Only words of the partner's own text, so this is no free door to the model.
    if (message?.author !== 'partner' || !message.content.includes(word)) {
      throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Word not found');
    }
    try {
      return await this.lookUp(
        [
          `Level: ${session.cefrLevel}`,
          `Word: ${quoted(word)}`,
          `Message: ${quoted(message.content)}`,
        ],
        dictionaryEntries(word),
      );
    } catch (error) {
      // An answer of the wrong shape counts as unavailable too.
      const code = llmErrorCode(error);
      this.logger.warn(`word meaning failed for session ${session.id}: ${code}`);
      throw new ApiException(503, code, LLM_ERROR_MESSAGES[code]);
    }
  }

  private async lookUp(asked: string[], entries: string[]): Promise<ReportWord> {
    const signal = AbortSignal.timeout(LOOKUP_BUDGET_MS);
    const ask = async (...note: string[]) =>
      Meaning.safeParse(
        await this.llm.generateObject(
          {
            purpose: 'word_meaning',
            systemInstruction: this.bundle.part('word-meaning'),
            input: [
              ...asked,
              'Dictionary (data):',
              ...entries.map((entry, index) => `${index + 1}. ${entry}`),
              ...note,
            ].join('\n'),
            jsonSchema: z.toJSONSchema(answerWith(entries.length)) as Record<string, unknown>,
          },
          signal,
        ),
      );
    const first = await ask();
    if (first.success && !hasForeignWord(first.data.meaningVi)) return first.data;
    // A small model slips into English or Chinese; told so, it often stays in Vietnamese the second time.
    const second = await ask('Write `meaningVi` in Vietnamese words only.').catch(() => first);
    const better = second.success && !hasForeignWord(second.data.meaningVi);
    return better || !first.success ? Meaning.parse(second.data) : first.data;
  }

  /** Puts the word in the learner's own review list, through the outbox like the report's words. */
  async save(userId: string, sessionId: string, word: ReportWord): Promise<void> {
    const session = await this.sessions.requireOwned(userId, sessionId);
    const envelope = createEnvelope(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY, {
      userId,
      sessionId: session.id,
      items: [wordItem(word)],
    });
    await this.outbox.add({ eventId: envelope.eventId, type: envelope.type, envelope });
  }
}
