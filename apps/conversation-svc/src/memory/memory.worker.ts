import { setTimeout as sleep } from 'node:timers/promises';

import { ROUTING_KEYS } from '@echo-lingo/contracts';
import type { EventEnvelope } from '@echo-lingo/contracts';
import { EventSubscriber } from '@echo-lingo/nest-common/messaging';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';

import { LearnerProfileClient } from '../learners/learner-profile.client';
import { LlmError } from '../llm/llm-provider';
import { MessageRepository } from '../persistence/message.repository';
import type { SessionRecord } from '../persistence/records';
import { SessionRepository } from '../persistence/session.repository';

import { FactExtractor } from './fact-extractor';
import type { FactChange } from './fact-extractor';
import { MemoryRepository } from './memory.repository';
import type { MemoryChange } from './memory.repository';
import { TextEmbedder } from './text-embedder';

/** Its own durable queue, so remembering never delays or breaks the report (FR-007). */
export const MEMORY_QUEUE = 'conversation-svc.session.ended.memory';
export const MEMORY_RETRY_DELAY_MS = Symbol('MEMORY_RETRY_DELAY_MS');

/** FR-007: tries in all, before the event goes to the dead-letter queue. */
const MAX_TRIES = 3;
/** FR-004. */
const MIN_LEARNER_MESSAGES = 3;
/** Nobody waits for these vectors, unlike the ones of a reply. */
const EMBED_TIMEOUT_MS = 10_000;
/** Texts in one request to speech-svc. */
const EMBED_BATCH = 32;

/**
 * Observer pattern: remembers what a finished session told about the learner (feature 016, research R5),
 * and makes the vectors that could not be made before (R10). Logs ids and counts only (FR-018).
 */
@Injectable()
export class MemoryWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger(MemoryWorker.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly messages: MessageRepository,
    private readonly learners: LearnerProfileClient,
    private readonly memories: MemoryRepository,
    private readonly extractor: FactExtractor,
    private readonly embedder: TextEmbedder,
    @Optional() @Inject(MEMORY_RETRY_DELAY_MS) private readonly retryDelayMs = 5000,
  ) {}

  onApplicationBootstrap(): void {
    void this.fillMissing();
  }

  @EventSubscriber({ type: ROUTING_KEYS.SESSION_ENDED, queue: MEMORY_QUEUE })
  async onSessionEnded({ payload }: EventEnvelope<'session.ended'>): Promise<void> {
    const { userId, sessionId } = payload;
    for (let tries = 1; ; tries += 1) {
      try {
        await this.remember(userId, sessionId);
        break;
      } catch (error) {
        const reason = error instanceof Error ? error.name : typeof error;
        this.logger.warn({ sessionId, tries, reason }, 'could not remember a session');
        // A refusal is the same the next time.
        const refused = error instanceof LlmError && error.kind === 'blocked';
        if (refused || tries >= MAX_TRIES) throw error;
        await sleep(this.retryDelayMs);
      }
    }
    await this.fillMissing();
  }

  /** Makes the vectors of memories that have none; what fails now is tried again the next time. */
  async fillMissing(): Promise<void> {
    try {
      for (;;) {
        const rows = await this.memories.withoutVector(EMBED_BATCH);
        if (rows.length === 0) return;
        const texts = rows.map((row) => row.text);
        const vectors = await this.embedder.embed(texts, { timeoutMs: EMBED_TIMEOUT_MS });
        if (!vectors) return;
        for (const [i, { id }] of rows.entries()) {
          await this.memories.setVector(id, vectors[i] ?? []);
        }
      }
    } catch (error) {
      const reason = error instanceof Error ? error.name : typeof error;
      this.logger.warn({ reason }, 'could not make the missing vectors');
    }
  }

  private async remember(userId: string, sessionId: string): Promise<void> {
    const session = await this.sessions.findOwned(sessionId, userId);
    if (!session || !tellsAboutLearner(session)) return;
    // Saving checks it again; this saves the model call of a repeated event.
    if (await this.memories.isDone(sessionId)) return;
    const said = (await this.messages.listBySession(sessionId)).filter(
      (message) => message.author === 'learner' && message.content.trim() !== '',
    );
    if (said.length < MIN_LEARNER_MESSAGES) return;
    if (!(await this.learners.profile(userId)).memoryEnabled) return;
    const changes = await this.extractor.extract(said, await this.memories.list(userId));
    const saved = await this.memories.saveForSession(
      userId,
      sessionId,
      await this.withVectors(changes),
      new Date(),
    );
    this.logger.log({ sessionId, changes: changes.length, saved }, 'session remembered');
  }

  private async withVectors(changes: readonly FactChange[]): Promise<MemoryChange[]> {
    const texts = changes.flatMap((change) => (change.action === 'repeat' ? [] : change.text));
    const vectors = texts.length
      ? await this.embedder.embed(texts, { timeoutMs: EMBED_TIMEOUT_MS })
      : null;
    let next = 0;
    return changes.map((change) =>
      change.action === 'repeat' ? change : { ...change, embedding: vectors?.[next++] ?? null },
    );
  }
}

/** FR-004: a role may be played on a topic, so what is said there is not about the learner. */
function tellsAboutLearner({ mode }: SessionRecord): boolean {
  return mode === 'free' || mode === 'image';
}
