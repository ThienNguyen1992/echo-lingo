import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { loadPresets } from './preset-topics';
import { TopicRepository } from './topic.repository';
import type { UpsertOutcome } from './topic.repository';

/** How long to wait before trying again when the database was not reachable at startup. */
export const SEED_RETRY_MS = 30_000;

/**
 * Puts the ready-made topics in the database at startup (R3): inserts new files, updates a row
 * whose file changed, leaves the rest alone and deletes nothing (a topic removed from the files
 * stays, so old sessions keep their link). Logs counts only. A missing database must not stop the
 * service (health reports it), so a failure is logged and retried.
 */
@Injectable()
export class PresetTopicSeeder implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PresetTopicSeeder.name);
  private retry: NodeJS.Timeout | undefined;

  constructor(private readonly topics: TopicRepository) {}

  async onModuleInit(): Promise<void> {
    // Invalid files throw here, before any database work: the service must not start with them.
    const presets = loadPresets();
    await this.seed(presets);
  }

  onModuleDestroy(): void {
    clearTimeout(this.retry);
  }

  private async seed(presets: ReturnType<typeof loadPresets>): Promise<void> {
    const counts: Record<UpsertOutcome, number> = { created: 0, updated: 0, unchanged: 0 };
    try {
      for (const preset of presets) counts[await this.topics.upsertLibrary(preset)] += 1;
    } catch {
      this.logger.warn(`seeding the topic library failed, retrying in ${SEED_RETRY_MS / 1000} s`);
      this.retry = setTimeout(() => void this.seed(presets), SEED_RETRY_MS);
      this.retry.unref();
      return;
    }
    this.logger.log(
      `topic library: ${counts.created} created, ${counts.updated} updated, ${counts.unchanged} unchanged`,
    );
  }
}
