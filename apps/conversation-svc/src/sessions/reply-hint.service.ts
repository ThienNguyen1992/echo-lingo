import { CONVERSATION_ERROR_CODES, ReplyHint } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import { quoted } from '../common/quote-data';
import { LLM_ERROR_MESSAGES, llmErrorCode } from '../llm/llm-error-code';
import { StructuredLlm } from '../llm/structured-llm';
import { MessageRepository } from '../persistence/message.repository';
import type { MessageRecord, SessionRecord } from '../persistence/records';
import { PromptBundle } from '../prompts/prompt-bundle';

import { SessionsService } from './sessions.service';

/** Under the gateway's 10 s proxy timeout, so the learner gets our error rather than a 504. */
const HINT_BUDGET_MS = 8_000;
/** Enough to see what was just asked; older turns do not change the next answer. */
const HINT_HISTORY = 6;
const HINT_JSON_SCHEMA = z.toJSONSchema(ReplyHint) as Record<string, unknown>;

/** Words, a sentence starter and an example answer for the partner's last message. Nothing is stored. */
@Injectable()
export class ReplyHintService {
  private readonly logger = new Logger(ReplyHintService.name);

  constructor(
    private readonly sessions: SessionsService,
    private readonly messages: MessageRepository,
    private readonly llm: StructuredLlm,
    private readonly bundle: PromptBundle,
  ) {}

  // shortcut: only the gateway's per-minute limit caps hints, add a per-learner cap when they eat the model quota.
  async hint(userId: string, sessionId: string): Promise<ReplyHint> {
    const session = await this.sessions.requireOwned(userId, sessionId);
    if (session.status === 'ended') {
      throw new ApiException(
        409,
        CONVERSATION_ERROR_CODES.SESSION_ENDED,
        LLM_ERROR_MESSAGES.SESSION_ENDED,
      );
    }
    const history = await this.messages.recent(session.id, HINT_HISTORY);
    try {
      const answer = await this.llm.generateObject(
        {
          purpose: 'reply_hint',
          systemInstruction: [this.bundle.part('hint'), this.bundle.part('safety')].join('\n\n'),
          input: hintInput(session, history),
          jsonSchema: HINT_JSON_SCHEMA,
        },
        AbortSignal.timeout(HINT_BUDGET_MS),
      );
      return ReplyHint.parse(answer);
    } catch (error) {
      // An answer of the wrong shape counts as unavailable too.
      const code = llmErrorCode(error);
      this.logger.warn(`hint failed for session ${session.id}: ${code}`);
      throw new ApiException(503, code, LLM_ERROR_MESSAGES[code]);
    }
  }
}

/** The level, the scene of a topic conversation and the last turns, the learner's words quoted. */
function hintInput(session: SessionRecord, history: readonly MessageRecord[]): string {
  const scene = session.topicSnapshot?.scenario;
  return [
    `Level: ${session.cefrLevel}`,
    ...(scene
      ? [`Scene: ${quoted(scene.setting)} The learner is ${quoted(scene.learnerRole)}.`]
      : []),
    'Conversation:',
    ...history.map(
      (message) =>
        `${message.author === 'partner' ? 'Partner' : 'Learner'}: ${quoted(message.content, 500)}`,
    ),
  ].join('\n');
}
