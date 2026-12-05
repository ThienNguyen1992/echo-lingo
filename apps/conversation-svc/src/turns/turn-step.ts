import type { Message } from '@echo-lingo/contracts';

import type { ChatTurn } from '../llm/llm-provider';
import type { MessageRecord, SessionRecord } from '../persistence/records';

/** Where a turn's progress goes (the SSE stream to the gateway). */
export interface TurnEmitter {
  accepted(learnerMessage: Message): void;
  delta(text: string): void;
  done(message: Message, turnCount: number): void;
}

/** Everything one turn needs and produces, handed from step to step. */
export interface TurnContext {
  session: SessionRecord;
  /** The request body as received; ValidateInputStep turns it into `input`. */
  body: unknown;
  input: string;
  /** Earlier messages, oldest first, without the current learner message. */
  history: ChatTurn[];
  /** Aborted when the gateway closes the call (Stop, disconnect). */
  signal: AbortSignal;
  emit: TurnEmitter;
  learnerMessage?: MessageRecord;
  replyText: string;
  /** The model failed after writing some text; that text is kept as a stopped reply. */
  failure?: unknown;
  partnerMessage?: MessageRecord;
  turnCount: number;
}

/**
 * One link of the turn chain (Chain of Responsibility,
 * https://refactoring.guru/design-patterns/chain-of-responsibility). A step does its part and
 * calls `next()` to hand over; throwing (or not calling `next`) stops the chain.
 */
export abstract class TurnStep {
  abstract readonly name: string;
  abstract handle(context: TurnContext, next: () => Promise<void>): Promise<void>;
}

/** A context with nothing filled in yet. */
export function newTurnContext(
  fields: Pick<TurnContext, 'session' | 'body' | 'signal' | 'emit'>,
): TurnContext {
  return { ...fields, input: '', history: [], replyText: '', turnCount: fields.session.turnCount };
}
