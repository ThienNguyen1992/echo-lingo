import { Logger } from '@nestjs/common';

import { NO_IMAGE_STATE } from '../src/images/image-state';
import type { LlmToolDeclaration } from '../src/llm/llm-provider';
import { ConversationTool } from '../src/tools/conversation-tool';
import type { ToolContext, ToolOutcome } from '../src/tools/conversation-tool';
import { ConversationToolRegistry } from '../src/tools/tool-registry';

// T017 (feature 006, research R2): tools by name; a broken tool never breaks the turn.
function context(overrides: Partial<ToolContext> = {}): ToolContext {
  return {
    userId: 'u',
    level: 'B1',
    signal: new AbortController().signal,
    pendingOfferTopic: null,
    sessionId: 's',
    images: NO_IMAGE_STATE,
    ...overrides,
  };
}

class Scripted extends ConversationTool {
  readonly declaration: LlmToolDeclaration;
  seen: { args: Record<string, unknown>; context: ToolContext }[] = [];
  constructor(
    name: string,
    private readonly behaviour: (context: ToolContext) => Promise<ToolOutcome> = async () => ({
      result: { status: 'ok' },
      continueWithResult: true,
    }),
  ) {
    super();
    this.declaration = { name, description: `tool ${name}`, parameters: {} };
  }
  execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
    this.seen.push({ args, context: ctx });
    return this.behaviour(ctx);
  }
}

describe('ConversationToolRegistry', () => {
  it('lists the declarations of its tools, in order', () => {
    const registry = new ConversationToolRegistry([new Scripted('a'), new Scripted('b')]);
    expect(registry.declarations().map((d) => d.name)).toEqual(['a', 'b']);
  });

  it('refuses two tools with one name', () => {
    expect(() => new ConversationToolRegistry([new Scripted('a'), new Scripted('a')])).toThrow(
      'two tools are named a',
    );
  });

  it('runs the tool of the call with its arguments and the context', async () => {
    const tool = new Scripted('a');
    const registry = new ConversationToolRegistry([tool]);
    const ctx = context({ pendingOfferTopic: 'pho' });
    const outcome = await registry.run({ name: 'a', args: { topic: 'pho' } }, ctx);
    expect(outcome).toEqual({ result: { status: 'ok' }, continueWithResult: true });
    expect(tool.seen[0]?.args).toEqual({ topic: 'pho' });
    expect(tool.seen[0]?.context.pendingOfferTopic).toBe('pho');
  });

  it('tells the model "unavailable" for an unknown tool, a throwing tool and a slow tool', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const registry = new ConversationToolRegistry(
      [
        new Scripted('boom', async () => {
          throw new Error('secret topic detail');
        }),
        new Scripted('slow', () => new Promise<ToolOutcome>(() => undefined)),
      ],
      30,
    );
    const unavailable = { result: { status: 'unavailable' }, continueWithResult: true };
    expect(await registry.run({ name: 'missing', args: {} }, context())).toEqual(unavailable);
    expect(await registry.run({ name: 'boom', args: {} }, context())).toEqual(unavailable);
    expect(await registry.run({ name: 'slow', args: { topic: 'private' } }, context())).toEqual(
      unavailable,
    );
    const logged = warn.mock.calls.map((c) => String(c[0])).join(' ');
    warn.mockRestore();
    expect(logged).not.toContain('private');
    expect(logged).not.toContain('secret');
  });

  it('gives the tool a signal that ends at the deadline', async () => {
    let seen: AbortSignal | undefined;
    const slow = new Scripted('slow', (ctx) => {
      seen = ctx.signal;
      return new Promise<ToolOutcome>(() => undefined);
    });
    await new ConversationToolRegistry([slow], 20).run({ name: 'slow', args: {} }, context());
    expect(seen?.aborted).toBe(true);
  });

  it('lets a Stop of the learner through instead of hiding it', async () => {
    const stop = new AbortController();
    const slow = new Scripted('slow', () => new Promise<ToolOutcome>(() => undefined));
    const pending = new ConversationToolRegistry([slow], 5000).run(
      { name: 'slow', args: {} },
      context({ signal: stop.signal }),
    );
    stop.abort();
    await expect(pending).rejects.toThrow();
  });
});
