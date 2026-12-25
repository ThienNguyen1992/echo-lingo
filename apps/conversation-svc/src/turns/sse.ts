import type { TurnStreamPayloads } from '@echo-lingo/contracts';
import type { Response } from 'express';
import type { z } from 'zod';

type StreamEvent = keyof typeof TurnStreamPayloads;

/**
 * Writes `text/event-stream` (contracts/conversation-api.md "Internal"). Headers go out with the
 * first event, so anything that fails before it is still answered as a normal JSON error.
 * Writes after the gateway closed the call are dropped.
 */
export class SseWriter {
  private opened = false;

  constructor(private readonly res: Response) {}

  get started(): boolean {
    return this.opened;
  }

  send<E extends StreamEvent>(event: E, data: z.infer<(typeof TurnStreamPayloads)[E]>): void {
    if (this.closed) return;
    if (!this.opened) {
      this.opened = true;
      this.res.status(200);
      this.res.setHeader('content-type', 'text/event-stream; charset=utf-8');
      this.res.setHeader('cache-control', 'no-store');
      this.res.setHeader('x-accel-buffering', 'no');
      this.res.flushHeaders();
    }
    this.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  end(): void {
    if (this.opened && !this.closed) this.res.end();
  }

  private get closed(): boolean {
    return this.res.writableEnded || this.res.destroyed;
  }
}
