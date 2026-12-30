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
/** One or two words are no help; asked for "3 to 5", a small model often gave two. */
const MIN_WORDS = 3;
/** A small model that first says what was asked answers that, and not an older question; `last` is not sent on. */
const HINT_JSON_SCHEMA = z.toJSONSchema(
  z.object({ last: z.string(), ...ReplyHint.shape, words: ReplyHint.shape.words.min(MIN_WORDS) }),
) as Record<string, unknown>;

/** As many words in a row as the partner's own are copied, not answered. */
const COPIED_WORDS = 8;

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [];

/** A piece of a sentence ("forward to playing with my friends"), or mostly the words of the partner's message. */
export function isPoorExample(example: string, partner: string): boolean {
  const words = wordsOf(example);
  const run = Math.min(COPIED_WORDS, Math.max(5, Math.ceil(words.length / 2)));
  const heard = ` ${wordsOf(partner).join(' ')} `;
  return (
    /^\p{Ll}/u.test(example.trim()) ||
    words.some(
      (_, at) =>
        at + run <= words.length && heard.includes(` ${words.slice(at, at + run).join(' ')} `),
    )
  );
}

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
    const signal = AbortSignal.timeout(HINT_BUDGET_MS);
    const ask = async (...note: string[]) =>
      ReplyHint.parse(
        await this.llm.generateObject(
          {
            purpose: 'reply_hint',
            systemInstruction: [this.bundle.part('hint'), this.bundle.part('safety')].join('\n\n'),
            input: [hintInput(session, history), ...note].join('\n'),
            jsonSchema: HINT_JSON_SCHEMA,
          },
          signal,
        ),
      );
    const partner = history.at(-1)?.content ?? '';
    try {
      let hint = await ask();
      if (isPoorExample(hint.example, partner)) {
        const first = hint;
        const second = await ask(
          `Not good enough: ${quoted(hint.example)}. Write a whole sentence about the learner's own life, in other words than the partner's.`,
        ).catch(() => first);
        if (!isPoorExample(second.example, partner)) hint = second;
      }
      // The learner sees that the sentence goes on, also when the model forgot the dots.
      return { ...hint, phrase: hint.phrase.replace(/[\s.…]*$/, '…') };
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
  const question = history
    .at(-1)
    ?.content.match(/[^.!?]+\?/g)
    ?.at(-1);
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
    // Asked once more at the end: a small model else answers an older question.
    ...(question ? [`The learner now answers this: ${quoted(question.trim())}`] : []),
  ].join('\n');
}
