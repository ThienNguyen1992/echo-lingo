import { ApiError } from '@/lib/api-client';
import { documentErrorText } from '@/lib/topics/document';
import { limitReachedText, refusalText } from '@/lib/topics/refusal-text';
import { topicErrorText } from '@/lib/topics/topic-copy';

/** Why a draft could not be made or saved, in words for the learner. */
export interface DraftFailure {
  message: string;
  retryable: boolean;
}

const RETRYABLE_CODES = new Set(['LLM_UNAVAILABLE', 'LLM_RATE_LIMITED']);

function mapCodeToMessage(code: string, details: Record<string, unknown>): string {
  if (code === 'TOPIC_REJECTED') {
    return refusalText(typeof details.reason === 'string' ? details.reason : '');
  }
  if (code === 'TOPIC_LIMIT_REACHED') {
    return limitReachedText(typeof details.retryAfterSec === 'number' ? details.retryAfterSec : 60);
  }
  return documentErrorText(code) ?? topicErrorText(code);
}

export function mapDraftError(failure: unknown): DraftFailure {
  if (!(failure instanceof ApiError)) {
    return { message: topicErrorText('UPSTREAM_UNAVAILABLE'), retryable: true };
  }
  const code = failure.body?.code ?? 'UPSTREAM_UNAVAILABLE';
  const details = (failure.body?.details ?? {}) as Record<string, unknown>;
  return {
    message: mapCodeToMessage(code, details),
    retryable: RETRYABLE_CODES.has(code),
  };
}
