import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { TopicDraft } from '@echo-lingo/contracts';
import { z } from 'zod';

import type { LibraryTopicInput } from './topic.repository';

/** `apps/conversation-svc/src/topics/presets` (tests) and `dist/topics/presets` (build assets). */
export const PRESETS_DIR = join(__dirname, 'presets');

/** What a preset file holds: the topic fields of data-model.md plus its seed key. */
export const PresetTopic = TopicDraft.pick({
  title: true,
  summaryVi: true,
  category: true,
  level: true,
  scenario: true,
  targetWords: true,
}).extend({ slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) });
export type PresetTopic = z.infer<typeof PresetTopic>;

/**
 * Reads and validates every `*.json` preset (R3). A file that breaks the contract (2–4 goals,
 * 6–10 words, limits) or repeats a slug stops the service at startup: a bad topic must never reach
 * a learner. `contentHash` is the hash of the file text, so a changed file updates only its row.
 */
export function loadPresets(dir = PRESETS_DIR): LibraryTopicInput[] {
  const seen = new Set<string>();
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const raw = readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n');
      const parsed = PresetTopic.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        const where = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
        throw new Error(`Preset ${file} is invalid (${where})`);
      }
      if (seen.has(parsed.data.slug)) throw new Error(`Preset ${file} repeats a slug`);
      seen.add(parsed.data.slug);
      const { slug, ...content } = parsed.data;
      return { ...content, slug, contentHash: createHash('sha256').update(raw).digest('hex') };
    });
}
