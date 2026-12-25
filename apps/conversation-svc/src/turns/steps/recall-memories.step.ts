import { TURN_TEXT_MAX } from '@echo-lingo/contracts';
import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ConversationConfig } from '../../config/env.schema';
import { Clock } from '../../mc/clock';
import { MemoryRepository } from '../../memory/memory.repository';
import type { FoundMemory } from '../../memory/memory.repository';
import { TextEmbedder } from '../../memory/text-embedder';
import { ConversationModeRegistry } from '../../modes/mode.registry';
import { countWords } from '../../reports/fluency-metrics';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** "Yes, sure." has no subject to search for (research R8). */
const MIN_WORDS = 3;
/** FR-008: candidates for one reply; the partner decides whether one fits. */
const MAX_CANDIDATES = 3;

/**
 * Chain of Responsibility link: finds the learner's memories closest in meaning to what they just said
 * (feature 016, research R8). Runs after the analysis has started, so a card never waits for it. An
 * extra: when it is late or fails, the reply goes on without memories (FR-011). Never logs a message or
 * a memory (FR-018).
 */
@Injectable()
export class RecallMemoriesStep extends TurnStep {
  readonly name = 'recall-memories';
  private readonly logger = new Logger(RecallMemoriesStep.name);

  constructor(
    private readonly modes: ConversationModeRegistry,
    private readonly embedder: TextEmbedder,
    private readonly memories: MemoryRepository,
    private readonly clock: Clock,
    @Inject(APP_CONFIG)
    private readonly config: Pick<ConversationConfig, 'MEMORY_RECALL_TIMEOUT_MS'>,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    if (context.profile?.memoryEnabled && this.modes.get(context.session.mode).usesMemory) {
      context.memories = countWords(context.input) < MIN_WORDS ? [] : await this.recall(context);
    }
    await next();
  }

  private async recall({ session, input, signal, timer }: TurnContext): Promise<FoundMemory[]> {
    const started = performance.now();
    const deadline = AbortSignal.timeout(this.config.MEMORY_RECALL_TIMEOUT_MS);
    const over = AbortSignal.any([signal, deadline]);
    try {
      const found = await Promise.race([
        this.search(session.userId, input, over),
        // The database call cannot be aborted, so the turn stops waiting for it instead.
        new Promise<never>((_resolve, reject) => {
          over.addEventListener('abort', () => reject(new Error('late')), { once: true });
        }),
      ]);
      if (found.length > 0) this.markUsed(session.userId, found);
      return found;
    } catch (error) {
      if (!signal.aborted) {
        const reason = error instanceof Error ? error.name : typeof error;
        this.logger.warn(`no memories this turn: ${deadline.aborted ? 'timeout' : reason}`);
      }
      return [];
    } finally {
      timer.set('recallMs', performance.now() - started);
    }
  }

  private async search(userId: string, input: string, signal: AbortSignal): Promise<FoundMemory[]> {
    const vectors = await this.embedder.embed([input.slice(0, TURN_TEXT_MAX)], {
      timeoutMs: this.config.MEMORY_RECALL_TIMEOUT_MS,
      signal,
    });
    const vector = vectors?.[0];
    return vector ? this.memories.search(userId, vector, MAX_CANDIDATES) : [];
  }

  /** The reply does not wait for this; a lost mark only changes which memory an opener takes next. */
  private markUsed(userId: string, found: readonly FoundMemory[]): void {
    const ids = found.map((memory) => memory.id);
    void this.memories.markUsed(userId, ids, this.clock.now()).catch(() => undefined);
  }
}
