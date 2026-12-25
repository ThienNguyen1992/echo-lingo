import { CONVERSATION_ERROR_CODES } from '@echo-lingo/contracts';
import type { TopicRefusal } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';

import { LLM_ERROR_MESSAGES } from '../llm/llm-error-code';

/** Fallback reason when the model's own safety filter blocks a request (`LlmError('blocked')`). */
export const BLOCKED_REFUSAL_REASON: TopicRefusal = 'not_a_situation';

/** 422 TOPIC_REJECTED with `{ reason }`; the web chooses the Vietnamese sentence from `reason`. */
export function rejectedTopicException(reason: TopicRefusal): ApiException {
  return new ApiException(
    422,
    CONVERSATION_ERROR_CODES.TOPIC_REJECTED,
    LLM_ERROR_MESSAGES.TOPIC_REJECTED,
    { reason },
  );
}
