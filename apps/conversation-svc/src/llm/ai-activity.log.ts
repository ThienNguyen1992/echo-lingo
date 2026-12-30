import type { AiActivity, AiCall } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

const MAX_CALLS = 500;

/**
 * The last calls of the language models, for the status page.
 * shortcut: in memory, so a restart empties it and every instance has its own; Redis when the service runs twice.
 */
@Injectable()
export class AiActivityLog {
  private readonly since = new Date().toISOString();
  private calls: AiCall[] = [];

  add(call: AiCall): void {
    this.calls = [call, ...this.calls].slice(0, MAX_CALLS);
  }

  report(): AiActivity {
    return { since: this.since, calls: this.calls };
  }
}
