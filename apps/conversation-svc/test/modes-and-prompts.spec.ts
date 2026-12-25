import { ApiException } from '@echo-lingo/nest-common';

import { ConversationModeStrategy } from '../src/modes/conversation-mode.strategy';
import type { ModeContext } from '../src/modes/conversation-mode.strategy';
import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { ConversationModeRegistry } from '../src/modes/mode.registry';
import { PromptBuilder } from '../src/prompts/prompt-builder';
import { PROMPT_VERSION, PromptBundle } from '../src/prompts/prompt-bundle';

// T019-T021 (feature 003): mode strategies, their registry, and the system instruction builder.

class ImageMode extends ConversationModeStrategy {
  readonly mode = 'image' as const;
  readonly promptParts = [] as const;
  openingInstruction(): string {
    return 'image';
  }
}

/** A mode with per-conversation text (feature 005 shape), to try the builder hook. */
class ScenarioMode extends ConversationModeStrategy {
  readonly mode = 'topic' as const;
  readonly promptParts = ['free-talk'] as const;
  openingInstruction(): string {
    return 'scenario';
  }
  override instructions({ level, unusedWords = [] }: ModeContext): readonly string[] {
    return [`SCENARIO for ${level}`, `UNUSED ${unusedWords.join(', ')}`];
  }
}

describe('ConversationModeRegistry', () => {
  const registry = new ConversationModeRegistry([new FreeTalkMode(), new ImageMode()]);

  it('hands out the free-talk strategy', () => {
    const free = registry.get('free');
    expect(free).toBeInstanceOf(FreeTalkMode);
    expect(free.enabledTools()).toEqual([]);
    expect(free.openingInstruction({ level: 'A1' })).toContain('A1');
  });

  it('hands out an available registered mode (Image talk is available since feature 007)', () => {
    expect(registry.get('image')).toBeInstanceOf(ImageMode);
  });

  it('refuses a mode with no registered strategy (400)', () => {
    const failure = (() => {
      try {
        return registry.get('custom');
      } catch (error) {
        return error;
      }
    })();
    expect(failure).toBeInstanceOf(ApiException);
    expect(failure).toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('PromptBundle and PromptBuilder', () => {
  const bundle = PromptBundle.load();

  it('loads every part the standard instruction needs', () => {
    for (const part of ['persona', 'length', 'safety', 'free-talk']) {
      expect(bundle.has(part)).toBe(true);
    }
    expect(bundle.versionFor('free')).toBe(`free@${PROMPT_VERSION}`);
    expect(() => bundle.part('nope')).toThrow(/"nope"/);
  });

  it('builds persona → level → length → safety → mode, in that order', () => {
    const text = PromptBuilder.standard(bundle, {
      mode: new FreeTalkMode(),
      context: { level: 'B1' },
    });
    const order = [
      bundle.part('persona'),
      'B1 on the CEFR scale',
      bundle.part('length'),
      bundle.part('safety'),
      bundle.part('free-talk'),
    ].map((section) => text.indexOf(section));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('adds the mode text after its prompt parts; free talk adds none (T016, feature 005)', () => {
    const scenario = new ScenarioMode();
    const text = PromptBuilder.standard(bundle, {
      mode: scenario,
      context: { level: 'B1', unusedWords: ['passport', 'key card'] },
    });
    expect(text).toContain('### How to speak at B1');
    expect(text.endsWith('SCENARIO for B1\n\nUNUSED passport, key card')).toBe(true);
    expect(text.indexOf(bundle.part('free-talk'))).toBeLessThan(text.indexOf('SCENARIO'));

    const free = new FreeTalkMode();
    const standard = (context: ModeContext) =>
      PromptBuilder.standard(bundle, { mode: free, context });
    expect(free.instructions({ level: 'B1', unusedWords: ['x'] })).toEqual([]);
    expect(standard({ level: 'B1', unusedWords: ['x'] })).toBe(standard({ level: 'B1' }));
  });

  it('lets a caller pick only some steps', () => {
    expect(new PromptBuilder(bundle).level('C2').build()).toContain('C2');
    expect(new PromptBuilder(bundle).build()).toBe('');
  });
});
