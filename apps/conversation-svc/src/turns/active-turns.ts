import { CONVERSATION_ERROR_CODES } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

/**
 * The replies running right now, one per session (FR-005), with the handle that stops each.
 * In memory: one conversation-svc instance in this release (plan "Scale").
 */
@Injectable()
export class ActiveTurns {
  private readonly running = new Map<string, AbortController>();

  /** Registers a reply for the session; 409 REPLY_IN_PROGRESS when one already runs. */
  start(sessionId: string): AbortController {
    if (this.running.has(sessionId)) {
      throw new ApiException(
        409,
        CONVERSATION_ERROR_CODES.REPLY_IN_PROGRESS,
        'The partner is still answering',
      );
    }
    const controller = new AbortController();
    this.running.set(sessionId, controller);
    return controller;
  }

  finish(sessionId: string, controller: AbortController): void {
    if (this.running.get(sessionId) === controller) this.running.delete(sessionId);
  }

  /** Stops the running reply of a session; false when none runs. */
  cancel(sessionId: string): boolean {
    const controller = this.running.get(sessionId);
    controller?.abort();
    return controller !== undefined;
  }

  isRunning(sessionId: string): boolean {
    return this.running.has(sessionId);
  }
}
