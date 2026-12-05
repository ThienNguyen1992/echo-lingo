import { CONVERSATION_ERROR_CODES } from '@echo-lingo/contracts';
import type { ConversationErrorCode } from '@echo-lingo/contracts';

import { LlmError } from './llm-provider';
import type { LlmErrorKind } from './llm-provider';

const CODE_OF_KIND: Record<LlmErrorKind, ConversationErrorCode> = {
  unavailable: CONVERSATION_ERROR_CODES.LLM_UNAVAILABLE,
  rate_limited: CONVERSATION_ERROR_CODES.LLM_RATE_LIMITED,
  blocked: CONVERSATION_ERROR_CODES.LLM_BLOCKED,
};

/** The learner-facing code of a model failure; anything unexpected counts as unavailable. */
export function llmErrorCode(error: unknown): ConversationErrorCode {
  return error instanceof LlmError
    ? CODE_OF_KIND[error.kind]
    : CONVERSATION_ERROR_CODES.LLM_UNAVAILABLE;
}

/** English text sent with the code; the web shows its own Vietnamese text for each code. */
export const LLM_ERROR_MESSAGES: Record<ConversationErrorCode, string> = {
  SESSION_ENDED: 'This conversation has ended',
  REPLY_IN_PROGRESS: 'The partner is still answering',
  LLM_UNAVAILABLE: 'The partner could not answer, please try again',
  LLM_RATE_LIMITED: 'The partner is busy, please try again in a moment',
  LLM_BLOCKED: 'The partner could not answer that message',
};
