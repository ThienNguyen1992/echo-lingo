import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ConversationMode } from '@echo-lingo/contracts';

/**
 * Version of the partner instructions (FR-013). Bump it when a prompt file changes meaning and
 * add `<name>.v<new>.md` files; the version is stored on every session (data-model.md
 * Session.prompt_version), so a conversation can be traced to the instructions it used.
 */
export const PROMPT_VERSION = 1;

/** `apps/conversation-svc/prompts`, both from `src/prompts` (tests) and `dist/prompts` (build). */
export const PROMPTS_DIR = join(__dirname, '..', '..', 'prompts');

/** The versioned prompt files, read once at startup; a missing part stops the service. */
export class PromptBundle {
  private constructor(
    private readonly parts: ReadonlyMap<string, string>,
    readonly version: number,
  ) {}

  static load(dir = PROMPTS_DIR, version = PROMPT_VERSION): PromptBundle {
    const suffix = `.v${version}.md`;
    const parts = new Map<string, string>();
    for (const file of readdirSync(dir)) {
      if (file.endsWith(suffix)) {
        parts.set(file.slice(0, -suffix.length), readFileSync(join(dir, file), 'utf8').trim());
      }
    }
    return new PromptBundle(parts, version);
  }

  has(name: string): boolean {
    return this.parts.has(name);
  }

  part(name: string): string {
    const text = this.parts.get(name);
    if (text === undefined) throw new Error(`Prompt part "${name}.v${this.version}.md" is missing`);
    return text;
  }

  /** What is stored in Session.prompt_version, e.g. `free@1`. */
  versionFor(mode: ConversationMode): string {
    return `${mode}@${this.version}`;
  }
}
