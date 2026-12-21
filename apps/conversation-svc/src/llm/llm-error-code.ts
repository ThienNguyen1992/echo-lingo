import { CONVERSATION_ERROR_CODES } from '@echo-lingo/contracts';
import type { ConversationErrorCode, MessageErrorCode } from '@echo-lingo/contracts';

import { LlmError } from './llm-provider';
import type { LlmErrorKind } from './llm-provider';

/** The model failure codes (also stored as Message.error_code). */
export type LlmErrorCode = Exclude<MessageErrorCode, 'CANCELLED'>;

const CODE_OF_KIND: Record<LlmErrorKind, LlmErrorCode> = {
  unavailable: CONVERSATION_ERROR_CODES.LLM_UNAVAILABLE,
  rate_limited: CONVERSATION_ERROR_CODES.LLM_RATE_LIMITED,
  blocked: CONVERSATION_ERROR_CODES.LLM_BLOCKED,
};

/** The learner-facing code of a model failure; anything unexpected counts as unavailable. */
export function llmErrorCode(error: unknown): LlmErrorCode {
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
  STT_UNAVAILABLE: 'Speech recognition is not available, please type your message',
  AUDIO_TOO_LARGE: 'The recording is too long, please keep it under a minute',
  AUDIO_INVALID: 'The recording could not be read, please try again',
  TOPIC_REJECTED: 'This topic cannot be used for practice',
  TOPIC_LIMIT_REACHED: 'You have made as many topics as you can today',
  FOLLOW_UP_DONE: 'This video was already talked about',
  IMAGE_TOO_LARGE: 'The photo is larger than 5 MB',
  IMAGE_UNSUPPORTED: 'The photo must be a jpg, png or webp',
  IMAGE_UNREADABLE: 'The photo could not be read as a picture',
  DOCUMENT_TOO_LARGE: 'The file is larger than 2 MB',
  DOCUMENT_UNSUPPORTED: 'The file must be a PDF, DOCX or UTF-8 TXT',
  DOCUMENT_UNREADABLE: 'No readable text could be extracted from the file',
  DOCUMENT_PERSONAL_DATA: 'Remove phone numbers and e-mail addresses and try again',
  DOCUMENT_MISSING: 'Please attach a document',
  MC_NOT_DUE: 'It is not time for that part of the conversation yet',
  MC_NOT_ACTIVE: 'This conversation has no guided stages',
  NO_WEAKNESS: 'No repeated weakness is ready to practise yet',
};
